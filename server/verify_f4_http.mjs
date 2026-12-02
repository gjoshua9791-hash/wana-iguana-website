// Feature 4 — HTTP tests of the ACTUAL mounted Express category route, over a
// real local TCP listener, using an INJECTED query seam (createCategoryRouter
// accepts fake query functions). These are INJECTED HTTP TESTS, NOT a database
// integration test and NOT a live Supabase connection: production db.ts and its
// verified TLS are never touched — the fakes return canned rows. Real DB
// integration (schema + seed) is covered by the isolated-DB shell harness
// verify_f4_favorites.sh (NOT run here).
//
// Focus: the Favorites contract through the real route + mapper —
//   * a plain item (Shrimp Cocktail) with no modifier groups,
//   * a required choose-one protein group where shrimp carries a +350 delta,
//   * a two-group item (zero-cost tortilla prep + optional mixed add-on) where
//     the add-on group is min 0 / max 1 (veggies/protein mutually exclusive),
//   * per-option doublePortion present (meats 299, seafood 349) vs null (veggies,
//     tortilla prep),
//   * taco fields inert (group.doubleMeat null, option.doubleMeatAvailable false).
//
// Run: node verify_f4_http.mjs   (from server/, after `npm run build`)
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

// Canned Favorites subset (enough to prove the shapes):
//   shrimp-cocktail  : plain item, no groups.
//   fajitas          : required protein (steak 0/dp299, shrimp +350/dp349).
//   quesadilla-deluxe: tortilla prep (0-cost, 1/1) + optional add-on (0/1) with
//                      steak +299/dp299, extra veggies +250/null, shrimp +349/dp349.
const CATALOG = { favorites: ['shrimp-cocktail', 'fajitas', 'quesadilla-deluxe'] }

const fajitasRow = (opt) => dvRow({
  item_id:'fajitas', item_name:'Fajitas', description:'d', variant_id:'fajitas-base', base_price_cents:1899,
  group_id:'fajitas-protein', label:'Choose one', min_select:1, max_select:1, group_sort:1, double_meat_price_delta_cents:null, ...opt })
const deluxePrep = (opt) => dvRow({
  item_id:'quesadilla-deluxe', item_name:'Quesadilla Deluxe', description:'d', variant_id:'quesadilla-deluxe-base', base_price_cents:1049,
  group_id:'deluxe-tortilla', label:'Choose a tortilla', min_select:1, max_select:1, group_sort:1, double_meat_price_delta_cents:null, ...opt })
const deluxeAddon = (opt) => dvRow({
  item_id:'quesadilla-deluxe', item_name:'Quesadilla Deluxe', description:'d', variant_id:'quesadilla-deluxe-base', base_price_cents:1049,
  group_id:'quesadilla-addon', label:'Add one (optional)', min_select:0, max_select:1, group_sort:2, double_meat_price_delta_cents:null, ...opt })

const ITEM_ROWS = {
  'shrimp-cocktail': [
    dvRow({ item_id:'shrimp-cocktail', item_name:'Shrimp Cocktail', description:'d', variant_id:'shrimp-cocktail-base', base_price_cents:2299 }),
  ],
  'fajitas': [
    fajitasRow({ option_id:'fajitas-steak',  option_name:'Steak',  price_delta_cents:0,   option_sort:1, double_meat_available:false, double_portion_price_delta_cents:299 }),
    fajitasRow({ option_id:'fajitas-shrimp', option_name:'Shrimp', price_delta_cents:350, option_sort:3, double_meat_available:false, double_portion_price_delta_cents:349 }),
  ],
  'quesadilla-deluxe': [
    deluxePrep({  option_id:'deluxe-tortilla-flour',       option_name:'One flour tortilla',    price_delta_cents:0,   option_sort:1, double_meat_available:false, double_portion_price_delta_cents:null }),
    deluxePrep({  option_id:'deluxe-tortilla-two-corn',    option_name:'Two corn tortillas',    price_delta_cents:0,   option_sort:2, double_meat_available:false, double_portion_price_delta_cents:null }),
    deluxeAddon({ option_id:'quesadilla-steak',            option_name:'Steak',                 price_delta_cents:299, option_sort:1, double_meat_available:false, double_portion_price_delta_cents:299 }),
    deluxeAddon({ option_id:'quesadilla-grilled-veggies',  option_name:'Extra Grilled Veggies', price_delta_cents:250, option_sort:5, double_meat_available:false, double_portion_price_delta_cents:null }),
    deluxeAddon({ option_id:'quesadilla-grilled-shrimp',   option_name:'Grilled Shrimp',        price_delta_cents:349, option_sort:7, double_meat_available:false, double_portion_price_delta_cents:349 }),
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
  const { status, body } = await getJson(`${base(sOk)}/api/menu/categories/favorites`)
  const byId = Object.fromEntries((body?.items ?? []).map(i => [i.id, i]))

  // 1. Category success + order.
  const ids = (body?.items ?? []).map(i => i.id)
  if (status === 200 && body.category === 'favorites' &&
      JSON.stringify(ids) === JSON.stringify(['shrimp-cocktail', 'fajitas', 'quesadilla-deluxe']))
    ok('favorites: 200, category echoed, items in order')
  else bad(`favorites list: ${status} ${JSON.stringify(ids)}`)

  // 2. Plain item: Shrimp Cocktail has no modifier groups.
  {
    const sc = byId['shrimp-cocktail']
    if (sc?.basePriceCents === 2299 && Array.isArray(sc?.modifierGroups) && sc.modifierGroups.length === 0)
      ok('shrimp-cocktail: plain item, basePriceCents 2299, modifierGroups []')
    else bad(`shrimp-cocktail: ${JSON.stringify(sc)}`)
  }

  // 3. Fajitas: required choose-one; shrimp +350 with doublePortion 349; steak dp 299.
  {
    const g = byId['fajitas']?.modifierGroups?.[0]
    const steak  = g?.options?.find(o => o.id === 'fajitas-steak')
    const shrimp = g?.options?.find(o => o.id === 'fajitas-shrimp')
    if (g?.id === 'fajitas-protein' && g?.minSelect === 1 && g?.maxSelect === 1 && g?.doubleMeat === null)
      ok('fajitas: required choose-one group, doubleMeat null')
    else bad(`fajitas group: ${JSON.stringify({ id: g?.id, min: g?.minSelect, max: g?.maxSelect, dm: g?.doubleMeat })}`)
    if (steak?.priceDeltaCents === 0 && JSON.stringify(steak?.doublePortion) === JSON.stringify({ priceDeltaCents: 299 }))
      ok('fajitas: steak free, doublePortion 299')
    else bad(`fajitas steak: ${JSON.stringify(steak)}`)
    if (shrimp?.priceDeltaCents === 350 && JSON.stringify(shrimp?.doublePortion) === JSON.stringify({ priceDeltaCents: 349 }))
      ok('fajitas: shrimp +350 over base, doublePortion 349')
    else bad(`fajitas shrimp: ${JSON.stringify(shrimp)}`)
  }

  // 4. Quesadilla Deluxe: two groups in order; prep zero-cost 1/1; add-on 0/1 mixed.
  {
    const q = byId['quesadilla-deluxe']
    const groupIds = (q?.modifierGroups ?? []).map(x => x.id)
    if (JSON.stringify(groupIds) === JSON.stringify(['deluxe-tortilla', 'quesadilla-addon']))
      ok('quesadilla-deluxe: groups [deluxe-tortilla, quesadilla-addon] in sort order')
    else bad(`quesadilla-deluxe groups: ${JSON.stringify(groupIds)}`)

    const prep = q?.modifierGroups?.find(x => x.id === 'deluxe-tortilla')
    if (prep?.minSelect === 1 && prep?.maxSelect === 1 &&
        prep?.options?.every(o => o.priceDeltaCents === 0 && o.doublePortion === null))
      ok('quesadilla-deluxe: tortilla prep required 1/1, zero-cost, never doubled')
    else bad(`deluxe prep: ${JSON.stringify(prep)}`)

    const addon = q?.modifierGroups?.find(x => x.id === 'quesadilla-addon')
    const o = Object.fromEntries((addon?.options ?? []).map(x => [x.id, x]))
    if (addon?.minSelect === 0 && addon?.maxSelect === 1)
      ok('quesadilla-deluxe: add-on optional choose-at-most-one (veggies/protein mutually exclusive)')
    else bad(`deluxe addon limits: ${JSON.stringify({ min: addon?.minSelect, max: addon?.maxSelect })}`)
    const steakOk = o['quesadilla-steak']?.priceDeltaCents === 299 && JSON.stringify(o['quesadilla-steak']?.doublePortion) === JSON.stringify({ priceDeltaCents: 299 })
    const vegOk   = o['quesadilla-grilled-veggies']?.priceDeltaCents === 250 && o['quesadilla-grilled-veggies']?.doublePortion === null
    const shrOk   = o['quesadilla-grilled-shrimp']?.priceDeltaCents === 349 && JSON.stringify(o['quesadilla-grilled-shrimp']?.doublePortion) === JSON.stringify({ priceDeltaCents: 349 })
    if (steakOk && vegOk && shrOk)
      ok('quesadilla-deluxe: add-on deltas steak 299/dp299, extra veggies 250/null, shrimp 349/dp349')
    else bad(`deluxe addon options: ${JSON.stringify(o)}`)
  }

  // 5. Taco fields inert across Favorites (doubleMeat null, doubleMeatAvailable false).
  {
    const allGroups = (body?.items ?? []).flatMap(i => i.modifierGroups ?? [])
    const dmNull = allGroups.every(g => g.doubleMeat === null)
    const dmaFalse = allGroups.flatMap(g => g.options).every(o => o.doubleMeatAvailable === false)
    if (dmNull && dmaFalse) ok('favorites: taco fields inert (doubleMeat null, doubleMeatAvailable false)')
    else bad(`favorites taco fields: dmNull=${dmNull} dmaFalse=${dmaFalse}`)
  }
} finally {
  await new Promise(r => sOk.close(r))
}

console.log(`\nSUMMARY ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
