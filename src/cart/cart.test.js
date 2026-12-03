import test from 'node:test'
import assert from 'node:assert/strict'
import { addLine, basePrice, cartSubtotal, configureItem } from './cart.js'
import { parseRoute } from '../utils/routes.js'
const item = { name: 'Taco', apiItem: { id: 'taco', variantId: 'base', basePriceCents: 525, modifierGroups: [
  { id: 'protein', label: 'Protein', minSelect: 1, maxSelect: 1, doubleMeat: { priceDeltaCents: 150 }, options: [
    { id: 'chicken', name: 'Chicken', priceDeltaCents: 0, doubleMeatAvailable: true },
    { id: 'veggies', name: 'Veggies', priceDeltaCents: 0, doubleMeatAvailable: false },
  ] },
] } }
test('Kids meal requires its side and drink and charges only selected upgrades', () => {
  const kids = { name: '#3 Mini Cheese Quesadilla', apiItem: {
    id: 'kids-mini-quesadilla', variantId: 'kids-mini-quesadilla-base', basePriceCents: 999,
    modifierGroups: [
      { id: 'kids-quesadilla-tortilla', label: 'Choose a tortilla', minSelect: 1, maxSelect: 1,
        options: [{ id: 'flour', name: 'Flour tortilla', priceDeltaCents: 0 }] },
      { id: 'kids-meat-addon', label: 'Add a meat?', minSelect: 0, maxSelect: 1,
        options: [{ id: 'steak', name: 'Steak', priceDeltaCents: 199 }] },
      { id: 'kids-side', label: 'Choose a side', minSelect: 1, maxSelect: 1,
        options: [{ id: 'fries', name: 'Fries', priceDeltaCents: 99 }] },
      { id: 'kids-drink', label: 'Choose a drink', minSelect: 1, maxSelect: 1,
        options: [{ id: 'none', name: 'No Drink', priceDeltaCents: 0 }] },
    ],
  } }
  assert.throws(() => configureItem(kids, { 'kids-quesadilla-tortilla': ['flour'] }), /Please select/)
  const selected = { 'kids-quesadilla-tortilla': ['flour'], 'kids-side': ['fries'], 'kids-drink': ['none'] }
  assert.equal(configureItem(kids, selected).unitCents, 1098)
  const withMeat = configureItem(kids, { ...selected, 'kids-meat-addon': ['steak'] })
  assert.equal(withMeat.unitCents, 1297)
  assert.deepEqual(withMeat.options, [
    'Choose a tortilla: Flour tortilla', 'Add a meat?: Steak',
    'Choose a side: Fries', 'Choose a drink: No Drink',
  ])
})
test('required choices and unknown options cannot enter the cart', () => {
  assert.throws(() => configureItem(item), /Please select/)
  assert.throws(() => configureItem(item, { protein: ['chicken', 'veggies'] }), /Please select/)
  assert.throws(() => configureItem(item, { protein: ['invalid'] }), /unavailable/)
})
test('configured prices use integer cents and vegetables cannot carry double meat', () => {
  assert.equal(configureItem(item, { protein: ['chicken'] }, { protein: true }).unitCents, 675)
  const vegetables = configureItem(item, { protein: ['veggies'] }, { protein: true })
  assert.equal(vegetables.unitCents, 525)
  assert.ok(!vegetables.options.includes('Double meat'))
})
test('identical selections merge while different customizations stay separate', () => {
  const chicken = configureItem(item, { protein: ['chicken'] })
  const double = configureItem(item, { protein: ['chicken'] }, { protein: true })
  const lines = addLine(addLine(addLine([], chicken), chicken), double)
  assert.equal(lines.length, 2)
  assert.equal(lines[0].quantity, 2)
  assert.equal(cartSubtotal(lines), 1725)
  assert.equal(cartSubtotal([]), 0)
})
test('static prices are parsed strictly and cart direct links work', () => {
  assert.equal(basePrice({ price: '$3.99' }), 399)
  assert.equal(basePrice({ price: 'Market price' }), null)
  assert.throws(() => configureItem({ name: 'Unknown' }), /Price unavailable/)
  assert.equal(configureItem({ name: 'Drink', price: '$3.99' }).unitCents, 399)
  assert.deepEqual(parseRoute('#/cart'), { page: 'cart', category: null })
})

test('session cart survives reload and ignores corrupt storage', async () => {
  const { readCart, saveCart } = await import('./cartStorage.js')
  let value
  const storage = { getItem: () => value, setItem: (_, next) => { value = next } }
  const line = configureItem(item, { protein: ['chicken'] })
  saveCart(storage, [line])
  assert.deepEqual(readCart(storage), [line])
  value = 'bad JSON'
  assert.deepEqual(readCart(storage), [])
  value = JSON.stringify([{ ...line, quantity: -1 }])
  assert.deepEqual(readCart(storage), [])
  const blocked = { getItem() { throw Error('blocked') }, setItem() { throw Error('blocked') } }
  assert.deepEqual(readCart(blocked), [])
  assert.doesNotThrow(() => saveCart(blocked, [line]))
})

test('Favorites totals, optional clear, and second-portion prices reach cart lines', () => {
  const deluxe = { name: 'Quesadilla Deluxe', apiItem: { id: 'quesadilla-deluxe',
    variantId: 'quesadilla-deluxe-base', basePriceCents: 1049, modifierGroups: [
      { id: 'deluxe-tortilla', label: 'Choose a tortilla', minSelect: 1, maxSelect: 1,
        doubleMeat: null, options: [{ id: 'flour', name: 'Flour', priceDeltaCents: 0, doublePortion: null }] },
      { id: 'quesadilla-addon', label: 'Add one', minSelect: 0, maxSelect: 1,
        doubleMeat: null, options: [
          { id: 'steak', name: 'Steak', priceDeltaCents: 299, doublePortion: { priceDeltaCents: 299 } },
          { id: 'shrimp', name: 'Shrimp', priceDeltaCents: 349, doublePortion: { priceDeltaCents: 349 } },
          { id: 'veggies', name: 'Veggies', priceDeltaCents: 250, doublePortion: null },
        ] },
    ] } }
  assert.throws(() => configureItem(deluxe), /Please select/)
  const tortilla = { 'deluxe-tortilla': ['flour'] }
  assert.equal(configureItem(deluxe, { ...tortilla, 'quesadilla-addon': ['steak'] },
    { 'quesadilla-addon': true }).unitCents, 1647)
  assert.equal(configureItem(deluxe, { ...tortilla, 'quesadilla-addon': ['shrimp'] },
    { 'quesadilla-addon': true }).unitCents, 1747)
  assert.equal(configureItem(deluxe, { ...tortilla, 'quesadilla-addon': [] },
    { 'quesadilla-addon': true }).unitCents, 1049)
  assert.throws(() => configureItem(deluxe, { ...tortilla, 'quesadilla-addon': ['steak', 'veggies'] }), /Please select/)
})

test('Fajitas and Burritos use option-specific double portions while tacos retain fallback', () => {
  const makeItem = (name, basePriceCents, group) => ({ name, apiItem: {
    id: name, variantId: 'base', basePriceCents, modifierGroups: [group],
  } })
  const fajitas = makeItem('Fajitas', 1899, { id: 'protein', label: 'Choose one',
    minSelect: 1, maxSelect: 1, doubleMeat: null,
    options: [{ id: 'shrimp', name: 'Shrimp', priceDeltaCents: 350,
      doublePortion: { priceDeltaCents: 349 } }] })
  assert.equal(configureItem(fajitas, { protein: ['shrimp'] }, { protein: true }).unitCents, 2598)
  const burrito = makeItem('Grande', 1349, { id: 'burrito-protein', label: 'Choose one',
    minSelect: 1, maxSelect: 1, doubleMeat: null, options: [
      { id: 'steak', name: 'Steak', priceDeltaCents: 0,
        doublePortion: { priceDeltaCents: 299 } },
      { id: 'veggies', name: 'Veggies', priceDeltaCents: 0, doublePortion: null },
    ] })
  assert.equal(configureItem(burrito, { 'burrito-protein': ['steak'] }, { 'burrito-protein': true }).unitCents, 1648)
  assert.equal(configureItem(burrito, { 'burrito-protein': ['veggies'] }, { 'burrito-protein': true }).unitCents, 1349)
  assert.equal(configureItem(item, { protein: ['chicken'] }, { protein: true }).unitCents, 675)
})
