// D2 mapper unit tests — pure, no database. Exercises grouping, null LEFT JOINs,
// ordering, de-duplication, and the zero-rows -> null contract.
import { mapRowsToItem } from './dist/menu/mapRows.js'
import assert from 'node:assert'

let pass = 0, fail = 0
const ok  = (m) => { console.log('PASS', m); pass++ }
const bad = (m) => { console.log('FAIL', m); fail++ }
const t = (name, fn) => { try { fn(); ok(name) } catch (e) { bad(name + ' -> ' + e.message) } }

const base = {
  item_id: 'taco-suave', item_name: 'Taco Suave', description: 'desc',
  variant_id: 'taco-suave-base', base_price_cents: 525,
}
const row = (o) => ({ ...base, group_id: null, label: null, min_select: null,
  max_select: null, group_sort: null, double_meat_price_delta_cents: null,
  option_id: null, option_name: null, price_delta_cents: null, option_sort: null,
  double_meat_available: null, double_portion_price_delta_cents: null, ...o })

// 1. Zero rows -> null (route maps to 404)
t('zero rows -> null', () => { assert.strictEqual(mapRowsToItem([]), null) })

// 2. Happy path: one group, two options, grouped + ordered + integer cents + ids
t('groups repeated join rows; preserves ids/cents/limits/order', () => {
  const rows = [
    row({ group_id: 'protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'steak',   option_name: 'Steak',   price_delta_cents: 0, option_sort: 1 }),
    row({ group_id: 'protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'chicken', option_name: 'Chicken', price_delta_cents: 0, option_sort: 2 }),
  ]
  const item = mapRowsToItem(rows)
  assert.strictEqual(item.id, 'taco-suave')
  assert.strictEqual(item.variantId, 'taco-suave-base')
  assert.strictEqual(item.basePriceCents, 525)
  assert.strictEqual(item.modifierGroups.length, 1, 'one unique group')
  const g = item.modifierGroups[0]
  assert.strictEqual(g.id, 'protein'); assert.strictEqual(g.label, 'Choose one')
  assert.strictEqual(g.minSelect, 1); assert.strictEqual(g.maxSelect, 1)
  assert.deepStrictEqual(g.options.map(o => o.id), ['steak', 'chicken'], 'steak then chicken')
  assert.strictEqual(g.options[0].priceDeltaCents, 0)
})

// 3. Ordering: rows arriving out of order get sorted by sort keys
t('explicit ordering regardless of row arrival order', () => {
  const rows = [
    row({ group_id: 'g2', label: 'B', min_select: 0, max_select: 1, group_sort: 2, option_id: 'o2b', option_name: 'o2b', price_delta_cents: 0, option_sort: 2 }),
    row({ group_id: 'g1', label: 'A', min_select: 0, max_select: 1, group_sort: 1, option_id: 'o1b', option_name: 'o1b', price_delta_cents: 0, option_sort: 5 }),
    row({ group_id: 'g1', label: 'A', min_select: 0, max_select: 1, group_sort: 1, option_id: 'o1a', option_name: 'o1a', price_delta_cents: 0, option_sort: 1 }),
    row({ group_id: 'g2', label: 'B', min_select: 0, max_select: 1, group_sort: 2, option_id: 'o2a', option_name: 'o2a', price_delta_cents: 0, option_sort: 1 }),
  ]
  const item = mapRowsToItem(rows)
  assert.deepStrictEqual(item.modifierGroups.map(g => g.id), ['g1', 'g2'])
  assert.deepStrictEqual(item.modifierGroups[0].options.map(o => o.id), ['o1a', 'o1b'])
  assert.deepStrictEqual(item.modifierGroups[1].options.map(o => o.id), ['o2a', 'o2b'])
})

// 4. Null group (variant with no groups) -> zero groups, no fake group
t('null group_id -> no groups fabricated', () => {
  const item = mapRowsToItem([row({})])
  assert.strictEqual(item.modifierGroups.length, 0)
})

// 5. Group present but null option_id -> group with zero options, no fake option
t('group with null option_id -> empty options, no fake option', () => {
  const item = mapRowsToItem([row({ group_id: 'g', label: 'G', min_select: 0, max_select: 1, group_sort: 1 })])
  assert.strictEqual(item.modifierGroups.length, 1)
  assert.strictEqual(item.modifierGroups[0].options.length, 0)
})

// 6. Duplicate option rows de-duplicated by id
t('duplicate option rows de-duplicated', () => {
  const rows = [
    row({ group_id: 'g', label: 'G', min_select: 1, max_select: 1, group_sort: 1, option_id: 'x', option_name: 'X', price_delta_cents: 0, option_sort: 1 }),
    row({ group_id: 'g', label: 'G', min_select: 1, max_select: 1, group_sort: 1, option_id: 'x', option_name: 'X', price_delta_cents: 0, option_sort: 1 }),
  ]
  const item = mapRowsToItem(rows)
  assert.strictEqual(item.modifierGroups.length, 1)
  assert.strictEqual(item.modifierGroups[0].options.length, 1, 'duplicate option id collapsed to one')
})

// 7. null description preserved as null (not coerced)
t('null description preserved', () => {
  assert.strictEqual(mapRowsToItem([row({ description: null })]).description, null)
})

// 8. Feature 2: double-meat fields emitted (group doubleMeat + option availability)
t('double-meat: group.doubleMeat non-null, per-option availability', () => {
  const rows = [
    row({ group_id: 'protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, double_meat_price_delta_cents: 150, option_id: 'steak',           option_name: 'Steak',           price_delta_cents: 0, option_sort: 1, double_meat_available: true  }),
    row({ group_id: 'protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, double_meat_price_delta_cents: 150, option_id: 'grilled-veggies', option_name: 'Grilled Veggies', price_delta_cents: 0, option_sort: 5, double_meat_available: false }),
  ]
  const g = mapRowsToItem(rows).modifierGroups[0]
  assert.deepStrictEqual(g.doubleMeat, { priceDeltaCents: 150 }, 'group doubleMeat from link')
  const steak = g.options.find(o => o.id === 'steak')
  const veg   = g.options.find(o => o.id === 'grilled-veggies')
  assert.strictEqual(steak.doubleMeatAvailable, true,  'meat is doubleable')
  assert.strictEqual(veg.doubleMeatAvailable,   false, 'veggies not doubleable')
})

// 9. Feature 2: no double meat -> group.doubleMeat is null (Duro/Del Mar shape)
t('double-meat: null link -> doubleMeat null', () => {
  const rows = [
    row({ group_id: 'protein-seafood', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, double_meat_price_delta_cents: null, option_id: 'grilled-fish', option_name: 'Grilled Fish', price_delta_cents: 0, option_sort: 1, double_meat_available: false }),
  ]
  const g = mapRowsToItem(rows).modifierGroups[0]
  assert.strictEqual(g.doubleMeat, null, 'no double meat offered -> null')
  assert.strictEqual(g.options[0].doubleMeatAvailable, false)
})

// 10. Feature 3: per-option doublePortion emitted (null when column null)
t('double-portion: emitted per option; null when not doubleable', () => {
  const rows = [
    row({ group_id: 'burrito-protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'burrito-steak',           option_name: 'Steak',           price_delta_cents: 0, option_sort: 1, double_portion_price_delta_cents: 299 }),
    row({ group_id: 'burrito-protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'burrito-grilled-veggies', option_name: 'Grilled Veggies', price_delta_cents: 0, option_sort: 5, double_portion_price_delta_cents: null }),
  ]
  const g = mapRowsToItem(rows).modifierGroups[0]
  assert.strictEqual(g.doubleMeat, null, 'burrito group: no taco group-level doubleMeat')
  const steak = g.options.find(o => o.id === 'burrito-steak')
  const veg   = g.options.find(o => o.id === 'burrito-grilled-veggies')
  assert.deepStrictEqual(steak.doublePortion, { priceDeltaCents: 299 }, 'meat doubleable +299')
  assert.strictEqual(veg.doublePortion, null, 'veggies not doubleable')
  assert.strictEqual(steak.doubleMeatAvailable, false, 'taco field untouched for burrito')
})

// 11. Feature 3: two groups per item, ordered by group_sort (protein then wet)
t('two groups per item ordered by group_sort', () => {
  const rows = [
    row({ group_id: 'wet-upgrade',     label: 'Make it wet?', min_select: 0, max_select: 1, group_sort: 2, option_id: 'wet',           option_name: 'Wet',   price_delta_cents: 429, option_sort: 1, double_portion_price_delta_cents: null }),
    row({ group_id: 'burrito-protein', label: 'Choose one',   min_select: 1, max_select: 1, group_sort: 1, option_id: 'burrito-steak', option_name: 'Steak', price_delta_cents: 0,   option_sort: 1, double_portion_price_delta_cents: 299 }),
  ]
  const item = mapRowsToItem(rows)
  assert.deepStrictEqual(item.modifierGroups.map(g => g.id), ['burrito-protein', 'wet-upgrade'], 'group_sort order')
  assert.strictEqual(item.modifierGroups[1].minSelect, 0, 'wet is optional')
  assert.strictEqual(item.modifierGroups[1].options[0].priceDeltaCents, 429)
})

// 12. Feature 3: Feature 2 shape unchanged — options still carry doublePortion key
t('existing taco option also carries doublePortion (null) — additive, non-breaking', () => {
  const rows = [
    row({ group_id: 'protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, double_meat_price_delta_cents: 150, option_id: 'steak', option_name: 'Steak', price_delta_cents: 0, option_sort: 1, double_meat_available: true }),
  ]
  const o = mapRowsToItem(rows).modifierGroups[0].options[0]
  assert.strictEqual(o.doubleMeatAvailable, true, 'taco eligibility preserved')
  assert.strictEqual(o.doublePortion, null, 'additive field present and null for tacos')
})

// 13. Feature 4 (Favorites): plain item (no groups) -> modifierGroups: []
t('favorites: plain item (Shrimp Cocktail) has no groups', () => {
  const item = mapRowsToItem([row({
    item_id: 'shrimp-cocktail', item_name: 'Shrimp Cocktail', description: 'desc',
    variant_id: 'shrimp-cocktail-base', base_price_cents: 2299,
  })])
  assert.strictEqual(item.id, 'shrimp-cocktail')
  assert.strictEqual(item.basePriceCents, 2299)
  assert.strictEqual(item.modifierGroups.length, 0, 'fixed item: no modifier groups')
})

// 14. Feature 4: Quesadilla Deluxe — two groups (zero-cost tortilla prep then
//     optional mixed add-on); per-option doublePortion present/null as confirmed.
t('favorites: Quesadilla Deluxe two groups, mixed add-on deltas + doublePortion', () => {
  const b = {
    item_id: 'quesadilla-deluxe', item_name: 'Quesadilla Deluxe', description: 'd',
    variant_id: 'quesadilla-deluxe-base', base_price_cents: 1049,
  }
  const rows = [
    // optional add-on group arrives first; must sort AFTER prep by group_sort
    row({ ...b, group_id: 'quesadilla-addon', label: 'Add one (optional)', min_select: 0, max_select: 1, group_sort: 2, option_id: 'quesadilla-steak',           option_name: 'Steak',                 price_delta_cents: 299, option_sort: 1, double_portion_price_delta_cents: 299 }),
    row({ ...b, group_id: 'quesadilla-addon', label: 'Add one (optional)', min_select: 0, max_select: 1, group_sort: 2, option_id: 'quesadilla-grilled-veggies', option_name: 'Extra Grilled Veggies', price_delta_cents: 250, option_sort: 5, double_portion_price_delta_cents: null }),
    row({ ...b, group_id: 'quesadilla-addon', label: 'Add one (optional)', min_select: 0, max_select: 1, group_sort: 2, option_id: 'quesadilla-grilled-shrimp',  option_name: 'Grilled Shrimp',        price_delta_cents: 349, option_sort: 7, double_portion_price_delta_cents: 349 }),
    row({ ...b, group_id: 'deluxe-tortilla',  label: 'Choose a tortilla',  min_select: 1, max_select: 1, group_sort: 1, option_id: 'deluxe-tortilla-flour',       option_name: 'One flour tortilla',    price_delta_cents: 0,   option_sort: 1, double_portion_price_delta_cents: null }),
  ]
  const item = mapRowsToItem(rows)
  assert.deepStrictEqual(item.modifierGroups.map(g => g.id), ['deluxe-tortilla', 'quesadilla-addon'], 'prep group first by group_sort')
  const prep = item.modifierGroups[0]
  assert.strictEqual(prep.minSelect, 1); assert.strictEqual(prep.maxSelect, 1)
  assert.strictEqual(prep.options[0].priceDeltaCents, 0, 'tortilla choice is zero-cost')
  assert.strictEqual(prep.options[0].doublePortion, null, 'prep never doubled')
  const addon = item.modifierGroups[1]
  assert.strictEqual(addon.minSelect, 0); assert.strictEqual(addon.maxSelect, 1, 'optional, choose at most one -> veggies/protein mutually exclusive')
  const steak = addon.options.find(o => o.id === 'quesadilla-steak')
  const veg   = addon.options.find(o => o.id === 'quesadilla-grilled-veggies')
  const shr   = addon.options.find(o => o.id === 'quesadilla-grilled-shrimp')
  assert.strictEqual(steak.priceDeltaCents, 299); assert.deepStrictEqual(steak.doublePortion, { priceDeltaCents: 299 })
  assert.strictEqual(veg.priceDeltaCents, 250);   assert.strictEqual(veg.doublePortion, null, 'extra veggies never doubled')
  assert.strictEqual(shr.priceDeltaCents, 349);   assert.deepStrictEqual(shr.doublePortion, { priceDeltaCents: 349 })
  assert.strictEqual(addon.doubleMeat, null, 'favorites: no taco group-level doubleMeat')
})

// 15. Feature 4: Fajitas — shrimp option is +350 over base with doublePortion 349,
//     meats free with doublePortion 299 (confirmed pricing shape).
t('favorites: Fajitas shrimp +350 / double 349; meats free / double 299', () => {
  const b = {
    item_id: 'fajitas', item_name: 'Fajitas', description: 'd',
    variant_id: 'fajitas-base', base_price_cents: 1899,
  }
  const rows = [
    row({ ...b, group_id: 'fajitas-protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'fajitas-steak',  option_name: 'Steak',  price_delta_cents: 0,   option_sort: 1, double_portion_price_delta_cents: 299 }),
    row({ ...b, group_id: 'fajitas-protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'fajitas-shrimp', option_name: 'Shrimp', price_delta_cents: 350, option_sort: 3, double_portion_price_delta_cents: 349 }),
  ]
  const g = mapRowsToItem(rows).modifierGroups[0]
  assert.strictEqual(g.minSelect, 1); assert.strictEqual(g.maxSelect, 1, 'required choose-one, no mixing')
  const steak  = g.options.find(o => o.id === 'fajitas-steak')
  const shrimp = g.options.find(o => o.id === 'fajitas-shrimp')
  assert.strictEqual(steak.priceDeltaCents, 0);   assert.deepStrictEqual(steak.doublePortion, { priceDeltaCents: 299 })
  assert.strictEqual(shrimp.priceDeltaCents, 350, 'shrimp +350 over the 1899 base (=2249)')
  assert.deepStrictEqual(shrimp.doublePortion, { priceDeltaCents: 349 }, 'double shrimp +349')
})

// 16. Feature 5 (Kids): Mini Quesadilla — four groups in sort order (tortilla,
//     optional add-on, side, drink); fries +99 vs rice 0; No Drink 0; add-on 199;
//     all double fields inert (doubleMeat null / doubleMeatAvailable false /
//     doublePortion null).
t('kids: Mini Quesadilla four groups, side/drink deltas, add-on 199, double fields inert', () => {
  const b = {
    item_id: 'kids-mini-quesadilla', item_name: '#3 Mini Cheese Quesadilla', description: 'd',
    variant_id: 'kids-mini-quesadilla-base', base_price_cents: 999,
  }
  const g = (group, sort, opt) => row({ ...b, group_id: group, label: 'L', min_select: opt.min, max_select: 1, group_sort: sort,
    option_id: opt.id, option_name: opt.name, price_delta_cents: opt.d, option_sort: opt.os })
  const rows = [
    // arrive out of order; mapper must sort by group_sort then option_sort
    g('kids-drink', 4, { min: 1, id: 'kids-drink-none', name: 'No Drink', d: 0, os: 13 }),
    g('kids-side', 3, { min: 1, id: 'kids-side-fries', name: 'Fries', d: 99, os: 4 }),
    g('kids-side', 3, { min: 1, id: 'kids-side-rice-beans', name: 'Rice and beans', d: 0, os: 1 }),
    g('kids-meat-addon', 2, { min: 0, id: 'kids-addon-steak', name: 'Steak', d: 199, os: 1 }),
    g('kids-quesadilla-tortilla', 1, { min: 1, id: 'kids-quesadilla-flour', name: 'Flour tortilla', d: 0, os: 1 }),
  ]
  const item = mapRowsToItem(rows)
  assert.strictEqual(item.basePriceCents, 999)
  assert.deepStrictEqual(item.modifierGroups.map(x => x.id),
    ['kids-quesadilla-tortilla', 'kids-meat-addon', 'kids-side', 'kids-drink'], 'groups in sort order')
  const tortilla = item.modifierGroups[0]
  const addon = item.modifierGroups[1]
  const side = item.modifierGroups[2]
  const drink = item.modifierGroups[3]
  assert.strictEqual(tortilla.minSelect, 1); assert.strictEqual(tortilla.maxSelect, 1)
  assert.strictEqual(addon.minSelect, 0); assert.strictEqual(addon.maxSelect, 1, 'add-on optional, choose at most one')
  assert.strictEqual(addon.options[0].priceDeltaCents, 199, 'added meat +199')
  assert.strictEqual(side.minSelect, 1)
  const fries = side.options.find(o => o.id === 'kids-side-fries')
  const rice = side.options.find(o => o.id === 'kids-side-rice-beans')
  assert.strictEqual(fries.priceDeltaCents, 99, 'fries +99'); assert.strictEqual(rice.priceDeltaCents, 0, 'rice+beans 0')
  assert.strictEqual(drink.options[0].priceDeltaCents, 0, 'No Drink 0')
  // all double fields inert across every kids group/option
  for (const grp of item.modifierGroups) {
    assert.strictEqual(grp.doubleMeat, null, 'kids group doubleMeat null')
    for (const o of grp.options) {
      assert.strictEqual(o.doubleMeatAvailable, false, 'kids option doubleMeatAvailable false')
      assert.strictEqual(o.doublePortion, null, 'kids option doublePortion null')
    }
  }
})

// 17. Feature 5 (Kids): Mini Taco — required protein group + side + drink; protein
//     options all 0.
t('kids: Mini Taco required protein (0) + side + drink groups', () => {
  const b = {
    item_id: 'kids-mini-taco', item_name: '#1 Mini Taco', description: 'd',
    variant_id: 'kids-mini-taco-base', base_price_cents: 999,
  }
  const rows = [
    row({ ...b, group_id: 'kids-mini-taco-protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'kids-taco-steak',   option_name: 'Steak',   price_delta_cents: 0, option_sort: 1 }),
    row({ ...b, group_id: 'kids-mini-taco-protein', label: 'Choose one', min_select: 1, max_select: 1, group_sort: 1, option_id: 'kids-taco-chicken', option_name: 'Chicken', price_delta_cents: 0, option_sort: 2 }),
    row({ ...b, group_id: 'kids-side',  label: 'Choose a side',  min_select: 1, max_select: 1, group_sort: 2, option_id: 'kids-side-rice-beans', option_name: 'Rice and beans', price_delta_cents: 0, option_sort: 1 }),
    row({ ...b, group_id: 'kids-drink', label: 'Choose a drink', min_select: 1, max_select: 1, group_sort: 3, option_id: 'kids-drink-pepsi',     option_name: 'Pepsi',          price_delta_cents: 0, option_sort: 1 }),
  ]
  const item = mapRowsToItem(rows)
  assert.deepStrictEqual(item.modifierGroups.map(x => x.id), ['kids-mini-taco-protein', 'kids-side', 'kids-drink'])
  const protein = item.modifierGroups[0]
  assert.strictEqual(protein.minSelect, 1); assert.strictEqual(protein.maxSelect, 1, 'required choose-one')
  assert.ok(protein.options.every(o => o.priceDeltaCents === 0), 'protein options all free')
  assert.ok(item.modifierGroups.every(g => g.minSelect === 1), 'taco: all three groups required')
})

console.log(`\nSUMMARY ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
