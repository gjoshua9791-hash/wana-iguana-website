import { conflict, notFound, slugify } from './validate.js'

/**
 * Read and write the menu tables that already exist in Supabase:
 *   menu_item, item_variant, modifier_group, modifier_option, variant_modifier_group
 *
 * This file only reads and changes ROWS. It never creates, alters or drops
 * tables, columns, policies or roles.
 *
 * Every function takes the `db` object from db.js. Anything that touches more
 * than one row runs in db.tx(), so a failure part-way leaves the menu unchanged.
 * Column names in UPDATE statements come only from the fixed lists below, never
 * from the request, and every value is passed as a $n parameter.
 */

const ITEM_COLUMNS = ['name', 'description', 'category', 'sort_order', 'is_active']
const VARIANT_COLUMNS = ['name', 'base_price_cents', 'is_active']
const GROUP_COLUMNS = ['name', 'label']
const OPTION_COLUMNS = ['name', 'price_delta_cents', 'sort_order', 'double_meat_available', 'double_portion_price_delta_cents']

/** Build "UPDATE table SET a = $1, b = $2 WHERE <key> = $3" from allowed columns only. */
async function updateRow(q, table, allowed, keyColumn, keyValue, fields) {
  const columns = allowed.filter(column => column in fields)
  const sets = columns.map((column, index) => `${column} = $${index + 1}`)
  const params = [...columns.map(column => fields[column]), keyValue]
  const { rows } = await q.query(
    `UPDATE public.${table} SET ${sets.join(', ')} WHERE ${keyColumn} = $${params.length} RETURNING *`,
    params,
  )
  return rows[0] ?? null
}

function groupBy(list, keyOf) {
  const map = new Map()
  for (const entry of list) {
    const key = keyOf(entry)
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(entry)
  }
  return map
}

/** Pick an id that is not taken yet: "taco", then "taco-2", "taco-3", ... */
async function uniqueId(q, table, base) {
  const { rows } = await q.query(`SELECT id FROM public.${table} WHERE id = $1 OR id LIKE $2`, [base, `${base}-%`])
  const taken = new Set(rows.map(row => row.id))
  if (!taken.has(base)) return base
  for (let n = 2; ; n += 1) {
    if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
  }
}

// ---------------------------------------------------------------------------
// Read the whole catalog (it is small: tens of items) in one consistent snapshot.
// ---------------------------------------------------------------------------

export async function loadCatalog(db) {
  return db.tx(async q => {
    // One query at a time: a single transaction connection runs statements in order anyway.
    const rows = async sql => (await q.query(sql)).rows
    const items = await rows('SELECT id, name, description, category, sort_order, is_active FROM public.menu_item ORDER BY category NULLS LAST, sort_order, id')
    const variants = await rows('SELECT id, item_id, name, base_price_cents, is_default, is_active FROM public.item_variant ORDER BY is_default DESC, base_price_cents, id')
    const links = await rows('SELECT variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents FROM public.variant_modifier_group ORDER BY sort_order, group_id')
    const groups = await rows('SELECT id, name, label FROM public.modifier_group ORDER BY name, id')
    const options = await rows('SELECT id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents FROM public.modifier_option ORDER BY sort_order, id')

    const linksByVariant = groupBy(links, link => link.variant_id)
    const variantsByItem = groupBy(
      variants.map(v => ({
        ...v,
        groups: (linksByVariant.get(v.id) ?? []).map(link => ({
          group_id: link.group_id,
          min_select: link.min_select,
          max_select: link.max_select,
          sort_order: link.sort_order,
          double_meat_price_delta_cents: link.double_meat_price_delta_cents,
        })),
      })),
      v => v.item_id,
    )
    const optionsByGroup = groupBy(options, o => o.group_id)

    return {
      items: items.map(item => ({ ...item, variants: variantsByItem.get(item.id) ?? [] })),
      groups: groups.map(group => ({ ...group, options: optionsByGroup.get(group.id) ?? [] })),
    }
  })
}

// ---------------------------------------------------------------------------
// Menu items
// ---------------------------------------------------------------------------

async function requireItem(q, itemId) {
  const { rows } = await q.query('SELECT * FROM public.menu_item WHERE id = $1', [itemId])
  if (!rows[0]) throw notFound('That menu item')
  return rows[0]
}

/**
 * Create a menu item together with its default (priced) variant, so it can
 * appear on the website straight away. Optionally copies the add-on groups
 * offered by another item's default variant (e.g. a new burrito gets the same
 * protein choices as an existing one).
 */
export async function createItem(db, input) {
  return db.tx(async q => {
    const id = await uniqueId(q, 'menu_item', slugify(input.name))

    let sortOrder = input.sort_order
    if (sortOrder === undefined) {
      const { rows } = await q.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM public.menu_item WHERE category = $1', [input.category])
      sortOrder = rows[0].next
    }

    await q.query(
      'INSERT INTO public.menu_item (id, name, description, category, sort_order, is_active) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, input.name, input.description, input.category, sortOrder, input.is_active],
    )

    const variantId = await uniqueId(q, 'item_variant', `${id}-${slugify(input.variant_name)}`)
    await q.query(
      'INSERT INTO public.item_variant (id, item_id, name, base_price_cents, is_default, is_active) VALUES ($1, $2, $3, $4, true, true)',
      [variantId, id, input.variant_name, input.price_cents],
    )

    if (input.copy_addons_from) {
      const { rows } = await q.query(
        `SELECT iv.id FROM public.item_variant iv
          WHERE iv.item_id = $1 AND iv.is_default AND iv.is_active LIMIT 1`,
        [input.copy_addons_from],
      )
      if (!rows[0]) throw notFound('The item to copy add-ons from')
      await q.query(
        `INSERT INTO public.variant_modifier_group (variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents)
         SELECT $1, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents
           FROM public.variant_modifier_group WHERE variant_id = $2`,
        [variantId, rows[0].id],
      )
    }
    return { id }
  })
}

export async function updateItem(db, itemId, fields) {
  const row = await updateRow(db, 'menu_item', ITEM_COLUMNS, 'id', itemId, fields)
  if (!row) throw notFound('That menu item')
  return row
}

/** Set the display order of a category's items: ids[0] gets position 1, and so on. */
export async function reorderItems(db, { category, ids }) {
  return db.tx(async q => {
    const { rows } = await q.query('SELECT id FROM public.menu_item WHERE category = $1 AND id = ANY($2)', [category, ids])
    if (rows.length !== ids.length) throw conflict('The menu changed while you were reordering. Refresh and try again.')
    for (const [index, id] of ids.entries()) {
      await q.query('UPDATE public.menu_item SET sort_order = $1 WHERE id = $2', [index + 1, id])
    }
    return { ok: true }
  })
}

/**
 * Permanently delete an item, its variants, and those variants' add-on links.
 * Add-on groups themselves are shared between items, so they are kept.
 */
export async function deleteItem(db, itemId) {
  return db.tx(async q => {
    await requireItem(q, itemId)
    await q.query(
      'DELETE FROM public.variant_modifier_group WHERE variant_id IN (SELECT id FROM public.item_variant WHERE item_id = $1)',
      [itemId],
    )
    await q.query('DELETE FROM public.item_variant WHERE item_id = $1', [itemId])
    await q.query('DELETE FROM public.menu_item WHERE id = $1', [itemId])
    return { ok: true }
  })
}

// ---------------------------------------------------------------------------
// Variants (sizes/versions of an item, each with its own price)
// ---------------------------------------------------------------------------

async function requireVariant(q, variantId) {
  const { rows } = await q.query('SELECT * FROM public.item_variant WHERE id = $1', [variantId])
  if (!rows[0]) throw notFound('That size/version')
  return rows[0]
}

export async function createVariant(db, itemId, input) {
  return db.tx(async q => {
    await requireItem(q, itemId)
    const id = await uniqueId(q, 'item_variant', `${itemId}-${slugify(input.name)}`)
    await q.query(
      'INSERT INTO public.item_variant (id, item_id, name, base_price_cents, is_default, is_active) VALUES ($1, $2, $3, $4, false, $5)',
      [id, itemId, input.name, input.base_price_cents, input.is_active],
    )
    return { id }
  })
}

export async function updateVariant(db, variantId, fields) {
  const row = await updateRow(db, 'item_variant', VARIANT_COLUMNS, 'id', variantId, fields)
  if (!row) throw notFound('That size/version')
  return row
}

/**
 * Make one variant the item's default (the price the website shows).
 * The old default is cleared first, inside the same transaction, which keeps
 * the database's "one active default per item" rule satisfied throughout.
 */
export async function setDefaultVariant(db, variantId) {
  return db.tx(async q => {
    const variant = await requireVariant(q, variantId)
    await q.query('UPDATE public.item_variant SET is_default = false WHERE item_id = $1 AND id <> $2 AND is_default', [variant.item_id, variantId])
    await q.query('UPDATE public.item_variant SET is_default = true, is_active = true WHERE id = $1', [variantId])
    return { ok: true }
  })
}

export async function deleteVariant(db, variantId) {
  return db.tx(async q => {
    const variant = await requireVariant(q, variantId)
    const { rows } = await q.query('SELECT count(*)::int AS n FROM public.item_variant WHERE item_id = $1', [variant.item_id])
    if (rows[0].n <= 1) {
      throw conflict('This is the item\'s only size/version. Delete the whole item instead, or add another size first.')
    }
    if (variant.is_default) {
      throw conflict('This is the default size (the price the website shows). Make another size the default first.')
    }
    await q.query('DELETE FROM public.variant_modifier_group WHERE variant_id = $1', [variantId])
    await q.query('DELETE FROM public.item_variant WHERE id = $1', [variantId])
    return { ok: true }
  })
}

// ---------------------------------------------------------------------------
// Which add-on groups a variant offers (variant_modifier_group)
// ---------------------------------------------------------------------------

export async function upsertLink(db, variantId, groupId, link) {
  return db.tx(async q => {
    await requireVariant(q, variantId)
    const { rows } = await q.query('SELECT id FROM public.modifier_group WHERE id = $1', [groupId])
    if (!rows[0]) throw notFound('That add-on group')
    await q.query(
      `INSERT INTO public.variant_modifier_group (variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (variant_id, group_id) DO UPDATE SET
         min_select = EXCLUDED.min_select, max_select = EXCLUDED.max_select,
         sort_order = EXCLUDED.sort_order, double_meat_price_delta_cents = EXCLUDED.double_meat_price_delta_cents`,
      [variantId, groupId, link.min_select, link.max_select, link.sort_order, link.double_meat_price_delta_cents],
    )
    return { ok: true }
  })
}

export async function deleteLink(db, variantId, groupId) {
  const { rows } = await db.query(
    'DELETE FROM public.variant_modifier_group WHERE variant_id = $1 AND group_id = $2 RETURNING variant_id',
    [variantId, groupId],
  )
  if (!rows[0]) throw notFound('That add-on on this item')
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Add-on groups and their choices
// ---------------------------------------------------------------------------

export async function createGroup(db, input) {
  return db.tx(async q => {
    const id = await uniqueId(q, 'modifier_group', slugify(input.name))
    await q.query('INSERT INTO public.modifier_group (id, name, label) VALUES ($1, $2, $3)', [id, input.name, input.label])
    return { id }
  })
}

export async function updateGroup(db, groupId, fields) {
  const row = await updateRow(db, 'modifier_group', GROUP_COLUMNS, 'id', groupId, fields)
  if (!row) throw notFound('That add-on group')
  return row
}

/** Delete a group and its choices. Refused while any item still offers it. */
export async function deleteGroup(db, groupId) {
  return db.tx(async q => {
    const { rows: group } = await q.query('SELECT id FROM public.modifier_group WHERE id = $1', [groupId])
    if (!group[0]) throw notFound('That add-on group')
    const { rows: users } = await q.query(
      `SELECT DISTINCT mi.name FROM public.variant_modifier_group vmg
         JOIN public.item_variant iv ON iv.id = vmg.variant_id
         JOIN public.menu_item mi ON mi.id = iv.item_id
        WHERE vmg.group_id = $1 ORDER BY mi.name`,
      [groupId],
    )
    if (users.length) {
      throw conflict(`This group is still offered on: ${users.map(u => u.name).join(', ')}. Remove it from those items first.`)
    }
    await q.query('DELETE FROM public.modifier_option WHERE group_id = $1', [groupId])
    await q.query('DELETE FROM public.modifier_group WHERE id = $1', [groupId])
    return { ok: true }
  })
}

export async function createOption(db, groupId, input) {
  return db.tx(async q => {
    const { rows } = await q.query('SELECT id FROM public.modifier_group WHERE id = $1', [groupId])
    if (!rows[0]) throw notFound('That add-on group')
    let sortOrder = input.sort_order
    if (sortOrder === undefined) {
      const { rows: next } = await q.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM public.modifier_option WHERE group_id = $1', [groupId])
      sortOrder = next[0].next
    }
    const id = await uniqueId(q, 'modifier_option', `${groupId}-${slugify(input.name)}`)
    await q.query(
      `INSERT INTO public.modifier_option (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, groupId, input.name, input.price_delta_cents, sortOrder, input.double_meat_available, input.double_portion_price_delta_cents],
    )
    return { id }
  })
}

export async function updateOption(db, optionId, fields) {
  const row = await updateRow(db, 'modifier_option', OPTION_COLUMNS, 'id', optionId, fields)
  if (!row) throw notFound('That choice')
  return row
}

export async function deleteOption(db, optionId) {
  const { rows } = await db.query('DELETE FROM public.modifier_option WHERE id = $1 RETURNING id', [optionId])
  if (!rows[0]) throw notFound('That choice')
  return { ok: true }
}
