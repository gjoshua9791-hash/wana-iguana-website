// Feature 5 — HTTP tests of the ACTUAL mounted Express category route, over a
// real local TCP listener, using an INJECTED query seam (createCategoryRouter
// accepts fake query functions). These are INJECTED HTTP TESTS, NOT a database
// integration test and NOT a live Supabase connection: production db.ts and its
// verified TLS are never touched — the fakes return canned rows. Real DB
// integration (schema + seed) is covered by verify_f5_kids.sh (NOT run here).
//
// Focus: the Kids Menu contract through the real route + mapper —
//   * four items in order,
//   * a required protein choice (#1 Mini Taco) + shared required side + drink,
//   * a multi-group item (#3 Mini Quesadilla: tortilla + optional add-on + side +
//     drink) where the add-on is min 0 / max 1 at +199,
//   * shared side group (fries +99, rest 0) and drink group (13 options incl.
//     No Drink, all 0),
//   * #1/#2 have no add-on group,
//   * all double fields inert (group.doubleMeat null, option.doubleMeatAvailable
//     false, option.doublePortion null).
//
// Run: node verify_f5_http.mjs   (from server/, after `npm run build`)
import http from 'node:http'
import express from 'express'
import { createCategoryRouter } from './dist/menu/categoryRouter.js'

let pass = 0, fail = 0
const ok  = (m) => { console.log('PASS', m); pass++ }
const bad = (m) => { console.log('FAIL', m); fail++ }

// ---- fake query layer (injected; no DB, no TLS) ----------------------------
const qr = (rows) => ({ rows, rowCount: rows.length, command: 'SELECT', oid: 0, fields: [] })
const dvRow = (o) => ({
  item_id:o.item_id, item_name:o.item_name, description:o.description ?? null,
  variant_id:o.variant_id, base_price_cents:o.base_price_cents,
  group_id:o.group_id ?? null, label:o.label ?? null, min_select:o.min_select ?? null,
  max_select:o.max_select ?? null, group_sort:o.group_sort ?? null,
  double_meat_price_delta_cents:o.double_meat_price_delta_cents ?? null,
  option_id:o.option_id ?? null, option_name:o.option_name ?? null,
  price_delta_cents:o.price_delta_cents ?? null, option_sort:o.option_sort ?? null,
  double_meat_available:o.double_meat_available ?? null,
  double_portion_price_delta_cents:o.double_portion_price_delta_cents ?? null,
})

// Shared side + drink option row-builders (same group reused across items).
const sideRows = (item, variant, sort) => [
  dvRow({ item_id:item, item_name:item, variant_id:variant, base_price_cents:999, group_id:'kids-side', label:'Choose a side', min_select:1, max_select:1, group_sort:sort, option_id:'kids-side-rice-beans',   option_name:'Rice and beans', price_delta_cents:0,  option_sort:1 }),
  dvRow({ item_id:item, item_name:item, variant_id:variant, base_price_cents:999, group_id:'kids-side', label:'Choose a side', min_select:1, max_select:1, group_sort:sort, option_id:'kids-side-double-rice', option_name:'Double rice',    price_delta_cents:0,  option_sort:2 }),
  dvRow({ item_id:item, item_name:item, variant_id:variant, base_price_cents:999, group_id:'kids-side', label:'Choose a side', min_select:1, max_select:1, group_sort:sort, option_id:'kids-side-double-beans',option_name:'Double beans',   price_delta_cents:0,  option_sort:3 }),
  dvRow({ item_id:item, item_name:item, variant_id:variant, base_price_cents:999, group_id:'kids-side', label:'Choose a side', min_select:1, max_select:1, group_sort:sort, option_id:'kids-side-fries',       option_name:'Fries',          price_delta_cents:99, option_sort:4 }),
]
// Drink: two representative options (Pepsi + No Drink), both 0.
const drinkRows = (item, variant, sort) => [
  dvRow({ item_id:item, item_name:item, variant_id:variant, base_price_cents:999, group_id:'kids-drink', label:'Choose a drink', min_select:1, max_select:1, group_sort:sort, option_id:'kids-drink-pepsi', option_name:'Pepsi',    price_delta_cents:0, option_sort:1 }),
  dvRow({ item_id:item, item_name:item, variant_id:variant, base_price_cents:999, group_id:'kids-drink', label:'Choose a drink', min_select:1, max_select:1, group_sort:sort, option_id:'kids-drink-none',  option_name:'No Drink', price_delta_cents:0, option_sort:13 }),
]

const CATALOG = { 'kids-menu': ['kids-mini-taco', 'kids-two-taquitos', 'kids-mini-quesadilla', 'kids-bean-cheese-burrito'] }

const ITEM_ROWS = {
  'kids-mini-taco': [
    dvRow({ item_id:'kids-mini-taco', item_name:'#1 Mini Taco', variant_id:'kids-mini-taco-base', base_price_cents:999, group_id:'kids-mini-taco-protein', label:'Choose one', min_select:1, max_select:1, group_sort:1, option_id:'kids-taco-steak',   option_name:'Steak',   price_delta_cents:0, option_sort:1 }),
    dvRow({ item_id:'kids-mini-taco', item_name:'#1 Mini Taco', variant_id:'kids-mini-taco-base', base_price_cents:999, group_id:'kids-mini-taco-protein', label:'Choose one', min_select:1, max_select:1, group_sort:1, option_id:'kids-taco-chicken', option_name:'Chicken', price_delta_cents:0, option_sort:2 }),
    ...sideRows('kids-mini-taco', 'kids-mini-taco-base', 2),
    ...drinkRows('kids-mini-taco', 'kids-mini-taco-base', 3),
  ],
  'kids-two-taquitos': [
    dvRow({ item_id:'kids-two-taquitos', item_name:'#2 Two Taquitos', variant_id:'kids-two-taquitos-base', base_price_cents:999, group_id:'kids-taquitos-choice', label:'Choose one', min_select:1, max_select:1, group_sort:1, option_id:'kids-taquitos-one-each', option_name:'One of each', price_delta_cents:0, option_sort:3 }),
    ...sideRows('kids-two-taquitos', 'kids-two-taquitos-base', 2),
    ...drinkRows('kids-two-taquitos', 'kids-two-taquitos-base', 3),
  ],
  'kids-mini-quesadilla': [
    dvRow({ item_id:'kids-mini-quesadilla', item_name:'#3 Mini Cheese Quesadilla', variant_id:'kids-mini-quesadilla-base', base_price_cents:999, group_id:'kids-quesadilla-tortilla', label:'Choose a tortilla', min_select:1, max_select:1, group_sort:1, option_id:'kids-quesadilla-flour', option_name:'Flour tortilla', price_delta_cents:0, option_sort:1 }),
    dvRow({ item_id:'kids-mini-quesadilla', item_name:'#3 Mini Cheese Quesadilla', variant_id:'kids-mini-quesadilla-base', base_price_cents:999, group_id:'kids-meat-addon', label:'Add a meat? (optional)', min_select:0, max_select:1, group_sort:2, option_id:'kids-addon-steak', option_name:'Steak', price_delta_cents:199, option_sort:1 }),
    ...sideRows('kids-mini-quesadilla', 'kids-mini-quesadilla-base', 3),
    ...drinkRows('kids-mini-quesadilla', 'kids-mini-quesadilla-base', 4),
  ],
  'kids-bean-cheese-burrito': [
    dvRow({ item_id:'kids-bean-cheese-burrito', item_name:'#4 Bean and Cheese Burrito', variant_id:'kids-bean-cheese-burrito-base', base_price_cents:999, group_id:'kids-meat-addon', label:'Add a meat? (optional)', min_select:0, max_select:1, group_sort:1, option_id:'kids-addon-chicken', option_name:'Chicken', price_delta_cents:199, option_sort:2 }),
    ...sideRows('kids-bean-cheese-burrito', 'kids-bean-cheese-burrito-base', 2),
    ...drinkRows('kids-bean-cheese-burrito', 'kids-bean-cheese-burrito-base', 3),
  ],
}

const okDeps = {
  queryCategoryItemIds: async (cat) => qr((CATALOG[cat] ?? []).map((id) => ({ id }))),
  queryDefaultVariant:  async (id)  => qr(ITEM_ROWS[id] ?? []),
}

function listen(app) {
  return new Promise((resolve) => {
    const srv = http.createServer(app)
    srv.listen(0, '127.0.0.1', () => resolve(srv))
  })
}
const appOk = express(); appOk.use(createCategoryRouter(okDeps))
const sOk = await listen(appOk)
const base = (s) => `http://127.0.0.1:${s.address().port}`

async function getJson(url) {
  const r = await fetch(url)
  let body
  try { body = await r.json() } catch { body = null }
  return { status: r.status, body: body ?? null }
}

try {
  const { status, body } = await getJson(`${base(sOk)}/api/menu/categories/kids-menu`)
  const byId = Object.fromEntries((body?.items ?? []).map(i => [i.id, i]))

  // 1. Category success + order.
  const ids = (body?.items ?? []).map(i => i.id)
  if (status === 200 && body.category === 'kids-menu' &&
      JSON.stringify(ids) === JSON.stringify(['kids-mini-taco', 'kids-two-taquitos', 'kids-mini-quesadilla', 'kids-bean-cheese-burrito']))
    ok('kids-menu: 200, category echoed, four items in order')
  else bad(`kids list: ${status} ${JSON.stringify(ids)}`)

  // 2. Mini Taco: required protein (0) + side + drink, all required.
  {
    const t = byId['kids-mini-taco']
    const groupIds = (t?.modifierGroups ?? []).map(g => g.id)
    const protein = t?.modifierGroups?.find(g => g.id === 'kids-mini-taco-protein')
    if (t?.basePriceCents === 999 &&
        JSON.stringify(groupIds) === JSON.stringify(['kids-mini-taco-protein', 'kids-side', 'kids-drink']) &&
        protein?.minSelect === 1 && protein?.maxSelect === 1 &&
        protein.options.every(o => o.priceDeltaCents === 0) &&
        (t.modifierGroups ?? []).every(g => g.minSelect === 1))
      ok('mini-taco: 999, protein+side+drink all required, protein free')
    else bad(`mini-taco: ${JSON.stringify({ base: t?.basePriceCents, groupIds, pm: protein?.minSelect })}`)
  }

  // 3. Two Taquitos: required taquitos choice, NO add-on group.
  {
    const q = byId['kids-two-taquitos']
    const groupIds = (q?.modifierGroups ?? []).map(g => g.id)
    const hasAddon = groupIds.includes('kids-meat-addon')
    if (JSON.stringify(groupIds) === JSON.stringify(['kids-taquitos-choice', 'kids-side', 'kids-drink']) && !hasAddon)
      ok('two-taquitos: taquitos choice + side + drink, NO add-on group')
    else bad(`two-taquitos groups: ${JSON.stringify(groupIds)}`)
  }

  // 4. Mini Quesadilla: four groups in order; add-on min0/max1 at 199; side fries 99.
  {
    const q = byId['kids-mini-quesadilla']
    const groupIds = (q?.modifierGroups ?? []).map(g => g.id)
    const addon = q?.modifierGroups?.find(g => g.id === 'kids-meat-addon')
    const side = q?.modifierGroups?.find(g => g.id === 'kids-side')
    const fries = side?.options?.find(o => o.id === 'kids-side-fries')
    const rice = side?.options?.find(o => o.id === 'kids-side-rice-beans')
    if (JSON.stringify(groupIds) === JSON.stringify(['kids-quesadilla-tortilla', 'kids-meat-addon', 'kids-side', 'kids-drink']))
      ok('mini-quesadilla: four groups [tortilla, add-on, side, drink] in order')
    else bad(`mini-quesadilla groups: ${JSON.stringify(groupIds)}`)
    if (addon?.minSelect === 0 && addon?.maxSelect === 1 && addon?.options?.[0]?.priceDeltaCents === 199)
      ok('mini-quesadilla: add-on optional (0/1), meat +199')
    else bad(`mini-quesadilla add-on: ${JSON.stringify({ min: addon?.minSelect, max: addon?.maxSelect, d: addon?.options?.[0]?.priceDeltaCents })}`)
    if (fries?.priceDeltaCents === 99 && rice?.priceDeltaCents === 0)
      ok('mini-quesadilla: side fries +99, rice+beans 0')
    else bad(`mini-quesadilla side: fries=${fries?.priceDeltaCents} rice=${rice?.priceDeltaCents}`)
  }

  // 5. Shared drink group: Pepsi and No Drink both 0.
  {
    const drink = byId['kids-bean-cheese-burrito']?.modifierGroups?.find(g => g.id === 'kids-drink')
    const none = drink?.options?.find(o => o.id === 'kids-drink-none')
    const pepsi = drink?.options?.find(o => o.id === 'kids-drink-pepsi')
    if (drink?.minSelect === 1 && none?.priceDeltaCents === 0 && pepsi?.priceDeltaCents === 0)
      ok('drink group required; No Drink 0 and Pepsi 0 (price unchanged either way)')
    else bad(`drink: ${JSON.stringify({ min: drink?.minSelect, none: none?.priceDeltaCents, pepsi: pepsi?.priceDeltaCents })}`)
  }

  // 6. Bean & Cheese Burrito: optional add-on, NO tortilla group.
  {
    const b = byId['kids-bean-cheese-burrito']
    const groupIds = (b?.modifierGroups ?? []).map(g => g.id)
    const addon = b?.modifierGroups?.find(g => g.id === 'kids-meat-addon')
    if (JSON.stringify(groupIds) === JSON.stringify(['kids-meat-addon', 'kids-side', 'kids-drink']) &&
        addon?.minSelect === 0 && addon?.maxSelect === 1)
      ok('bean-cheese-burrito: optional add-on + side + drink, no tortilla group')
    else bad(`bean-cheese-burrito groups: ${JSON.stringify(groupIds)}`)
  }

  // 7. Double fields inert across every Kids group/option.
  {
    const allGroups = (body?.items ?? []).flatMap(i => i.modifierGroups ?? [])
    const dmNull = allGroups.every(g => g.doubleMeat === null)
    const optsInert = allGroups.flatMap(g => g.options).every(o => o.doubleMeatAvailable === false && o.doublePortion === null)
    if (dmNull && optsInert) ok('kids: double fields inert (doubleMeat null, doubleMeatAvailable false, doublePortion null)')
    else bad(`kids double fields: dmNull=${dmNull} optsInert=${optsInert}`)
  }
} finally {
  await new Promise(r => sOk.close(r))
}

console.log(`\nSUMMARY ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
