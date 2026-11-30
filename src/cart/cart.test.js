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
