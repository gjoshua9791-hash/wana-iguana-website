import { test, before, after, describe } from 'node:test'
import assert from 'node:assert/strict'
import { startTestServer } from '../test-support/testServer.js'

// The food website's own queries (copied from server/src/menu/queries.ts), used
// to prove that dashboard edits show up on the website exactly as expected.
const WEBSITE_CATEGORY_SQL = 'SELECT id FROM public.menu_item WHERE category = $1 AND is_active ORDER BY sort_order, id'
const WEBSITE_ITEM_SQL = `
WITH default_variant AS (
  SELECT iv.id, iv.item_id, iv.base_price_cents
  FROM public.item_variant iv
  JOIN public.menu_item mi ON mi.id = iv.item_id AND mi.is_active
  WHERE iv.item_id = $1 AND iv.is_default AND iv.is_active
  LIMIT 1
)
SELECT mi.name AS item_name, dv.base_price_cents, mg.id AS group_id, mo.id AS option_id
FROM default_variant dv
JOIN public.menu_item mi ON mi.id = dv.item_id
LEFT JOIN public.variant_modifier_group vmg ON vmg.variant_id = dv.id
LEFT JOIN public.modifier_group mg ON mg.id = vmg.group_id
LEFT JOIN public.modifier_option mo ON mo.group_id = mg.id
ORDER BY vmg.sort_order, mo.sort_order`

let s
before(async () => { s = await startTestServer() })
after(async () => { await s.close() })

describe('sign-in', () => {
  test('menu data is refused without signing in', async () => {
    const res = await s.call('GET', '/api/catalog')
    assert.equal(res.status, 401)
  })

  test('a wrong password is refused', async () => {
    const res = await s.call('POST', '/api/auth/login', { password: 'nope' })
    assert.equal(res.status, 401)
  })

  test('the right password signs in', async () => {
    assert.equal((await s.login()).status, 200)
    assert.deepEqual((await s.call('GET', '/api/auth/me')).data, { signedIn: true })
  })

  test('changes must be sent as JSON (blocks cross-site form posts)', async () => {
    const res = await s.call('POST', '/api/items', 'name=x', { json: false })
    assert.equal(res.status, 415)
  })
})

describe('reading the catalog', () => {
  test('returns every seeded item, variant and add-on group', async () => {
    const { status, data } = await s.call('GET', '/api/catalog')
    assert.equal(status, 200)
    assert.equal(data.items.length, 25)
    assert.equal(data.groups.length, 22)
    const taco = data.items.find(i => i.id === 'taco-suave')
    assert.equal(taco.variants[0].base_price_cents, 525)
    assert.ok(taco.variants[0].groups.some(g => g.group_id === 'protein'))
  })
})

describe('menu items', () => {
  test('creating an item adds a default price and copies add-ons, and the website shows it', async () => {
    const res = await s.call('POST', '/api/items', {
      name: 'Carnitas Burrito', description: 'Slow-cooked pork.', category: 'burritos',
      price_cents: 1399, copy_addons_from: 'super-burrito',
    })
    assert.equal(res.status, 200)
    assert.equal(res.data.id, 'carnitas-burrito')

    const ids = (await s.db.query(WEBSITE_CATEGORY_SQL, ['burritos'])).rows.map(r => r.id)
    assert.equal(ids.at(-1), 'carnitas-burrito', 'new item goes to the end of its category')

    const rows = (await s.db.query(WEBSITE_ITEM_SQL, ['carnitas-burrito'])).rows
    assert.equal(rows[0].base_price_cents, 1399)
    const copied = new Set(rows.map(r => r.group_id))
    const source = new Set((await s.db.query(WEBSITE_ITEM_SQL, ['super-burrito'])).rows.map(r => r.group_id))
    assert.deepEqual(copied, source)
  })

  test('a second item with the same name gets its own id', async () => {
    const res = await s.call('POST', '/api/items', { name: 'Carnitas Burrito', category: 'burritos', price_cents: 1 })
    assert.equal(res.data.id, 'carnitas-burrito-2')
  })

  test('bad input is refused with a clear message', async () => {
    const cases = [
      [{ name: '', category: 'burritos', price_cents: 100 }, /Name is required/],
      [{ name: 'X', category: 'Burritos!', price_cents: 100 }, /Category must use/],
      [{ name: 'X', category: 'burritos', price_cents: -5 }, /Price must be/],
      [{ name: 'X', category: 'burritos', price_cents: 1.5 }, /Price must be/],
      [{ name: 'X', category: 'burritos', price_cents: 100, is_admin: true }, /Unknown field/],
    ]
    for (const [body, message] of cases) {
      const res = await s.call('POST', '/api/items', body)
      assert.equal(res.status, 400, JSON.stringify(body))
      assert.match(res.data.message, message)
    }
  })

  test('editing and hiding an item updates the website', async () => {
    let res = await s.call('PATCH', '/api/items/taco-duro', { name: 'Taco Duro Crunch', description: null })
    assert.equal(res.status, 200)
    assert.equal(res.data.name, 'Taco Duro Crunch')
    assert.equal((await s.db.query(WEBSITE_ITEM_SQL, ['taco-duro'])).rows[0].item_name, 'Taco Duro Crunch')

    res = await s.call('PATCH', '/api/items/taco-duro', { is_active: false })
    assert.equal(res.status, 200)
    const visible = (await s.db.query(WEBSITE_CATEGORY_SQL, ['original-tacos'])).rows.map(r => r.id)
    assert.ok(!visible.includes('taco-duro'))

    await s.call('PATCH', '/api/items/taco-duro', { is_active: true })
    assert.ok((await s.db.query(WEBSITE_CATEGORY_SQL, ['original-tacos'])).rows.some(r => r.id === 'taco-duro'))
  })

  test('editing an unknown item is a 404, and an empty edit is refused', async () => {
    assert.equal((await s.call('PATCH', '/api/items/no-such-item', { name: 'X' })).status, 404)
    assert.equal((await s.call('PATCH', '/api/items/taco-duro', {})).status, 400)
  })

  test('reordering a category changes the website order', async () => {
    const before = (await s.db.query(WEBSITE_CATEGORY_SQL, ['original-tacos'])).rows.map(r => r.id)
    const reversed = [...before].reverse()
    assert.equal((await s.call('POST', '/api/items/reorder', { category: 'original-tacos', ids: reversed })).status, 200)
    assert.deepEqual((await s.db.query(WEBSITE_CATEGORY_SQL, ['original-tacos'])).rows.map(r => r.id), reversed)
  })

  test('reordering with an item from another category is refused and changes nothing', async () => {
    const before = (await s.db.query(WEBSITE_CATEGORY_SQL, ['original-tacos'])).rows.map(r => r.id)
    const res = await s.call('POST', '/api/items/reorder', { category: 'original-tacos', ids: [...before, 'fajitas'] })
    assert.equal(res.status, 409)
    assert.deepEqual((await s.db.query(WEBSITE_CATEGORY_SQL, ['original-tacos'])).rows.map(r => r.id), before)
  })

  test('deleting an item removes its sizes and add-on links but keeps shared add-on groups', async () => {
    const res = await s.call('DELETE', '/api/items/carnitas-burrito')
    assert.equal(res.status, 200)
    const left = await s.db.query("SELECT count(*)::int AS n FROM public.item_variant WHERE item_id = 'carnitas-burrito'")
    assert.equal(left.rows[0].n, 0)
    const links = await s.db.query("SELECT count(*)::int AS n FROM public.variant_modifier_group WHERE variant_id LIKE 'carnitas-burrito-%' AND variant_id NOT LIKE 'carnitas-burrito-2%'")
    assert.equal(links.rows[0].n, 0)
    const groups = await s.db.query("SELECT count(*)::int AS n FROM public.modifier_group WHERE id = 'burrito-protein'")
    assert.equal(groups.rows[0].n, 1)
    assert.equal((await s.call('DELETE', '/api/items/carnitas-burrito')).status, 404)
  })
})

describe('sizes / variants', () => {
  let largeId

  test('adding a size does not change the price the website shows', async () => {
    const res = await s.call('POST', '/api/items/fajitas/variants', { name: 'Family size', base_price_cents: 3499 })
    assert.equal(res.status, 200)
    largeId = res.data.id
    assert.equal(largeId, 'fajitas-family-size')
    assert.equal((await s.db.query(WEBSITE_ITEM_SQL, ['fajitas'])).rows[0].base_price_cents, 1899)
  })

  test('making it the default switches the website price, keeping exactly one default', async () => {
    assert.equal((await s.call('POST', `/api/variants/${largeId}/make-default`)).status, 415, 'needs a JSON body')
    const res = await s.call('POST', `/api/variants/${largeId}/make-default`, {})
    assert.equal(res.status, 200)
    assert.equal((await s.db.query(WEBSITE_ITEM_SQL, ['fajitas'])).rows[0].base_price_cents, 3499)
    const defaults = await s.db.query("SELECT id FROM public.item_variant WHERE item_id = 'fajitas' AND is_default")
    assert.deepEqual(defaults.rows.map(r => r.id), [largeId])
  })

  test('the default size cannot be deleted; another size can', async () => {
    const res = await s.call('DELETE', `/api/variants/${largeId}`)
    assert.equal(res.status, 409)
    assert.match(res.data.message, /default/)
    assert.equal((await s.call('POST', '/api/variants/fajitas-base/make-default', {})).status, 200)
    assert.equal((await s.call('DELETE', `/api/variants/${largeId}`)).status, 200)
  })

  test("an item's only size cannot be deleted", async () => {
    const res = await s.call('DELETE', '/api/variants/torta-base')
    assert.equal(res.status, 409)
    assert.match(res.data.message, /only size/)
  })

  test('changing a price shows on the website', async () => {
    assert.equal((await s.call('PATCH', '/api/variants/torta-base', { base_price_cents: 1249 })).status, 200)
    assert.equal((await s.db.query(WEBSITE_ITEM_SQL, ['torta'])).rows[0].base_price_cents, 1249)
  })
})

describe('add-on groups and choices', () => {
  let groupId
  let optionId

  test('create a group and a choice, then offer it on an item', async () => {
    let res = await s.call('POST', '/api/groups', { name: 'Salsa', label: 'Pick a salsa' })
    assert.equal(res.status, 200)
    groupId = res.data.id
    res = await s.call('POST', `/api/groups/${groupId}/options`, { name: 'Salsa Verde', price_delta_cents: 50 })
    assert.equal(res.status, 200)
    optionId = res.data.id
    res = await s.call('PUT', `/api/variants/torta-base/groups/${groupId}`, { min_select: 0, max_select: 1, sort_order: 9 })
    assert.equal(res.status, 200)
    const options = (await s.db.query(WEBSITE_ITEM_SQL, ['torta'])).rows.map(r => r.option_id)
    assert.ok(options.includes(optionId))
  })

  test('max choices below min choices is refused', async () => {
    const res = await s.call('PUT', `/api/variants/torta-base/groups/${groupId}`, { min_select: 3, max_select: 1 })
    assert.equal(res.status, 400)
  })

  test('a group still offered on an item cannot be deleted', async () => {
    const res = await s.call('DELETE', `/api/groups/${groupId}`)
    assert.equal(res.status, 409)
    assert.match(res.data.message, /Torta/)
  })

  test('edit and delete a choice, then remove and delete the group', async () => {
    assert.equal((await s.call('PATCH', `/api/options/${optionId}`, { price_delta_cents: 75, double_portion_price_delta_cents: 150 })).status, 200)
    assert.equal((await s.call('DELETE', `/api/options/${optionId}`)).status, 200)
    assert.equal((await s.call('DELETE', `/api/variants/torta-base/groups/${groupId}`)).status, 200)
    assert.equal((await s.call('DELETE', `/api/groups/${groupId}`)).status, 200)
    const left = await s.db.query('SELECT count(*)::int AS n FROM public.modifier_group WHERE id = $1', [groupId])
    assert.equal(left.rows[0].n, 0)
  })
})

describe('sign-out', () => {
  test('after signing out, menu data is refused again', async () => {
    await s.call('POST', '/api/auth/logout', {})
    assert.equal((await s.call('GET', '/api/catalog')).status, 401)
  })
})
