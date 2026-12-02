import test from 'node:test'
import assert from 'node:assert/strict'
import { answerMenuQuestion } from './menuAssistant.js'

const sections = [
  { category: 'Original Tacos', items: [{ id: 'taco-suave', name: 'Taco Suave', description: 'Steak or chicken, lettuce and cheese.', price: '$5.25', popular: true }] },
  { category: 'Favorites', items: [{ id: 'fajitas', name: 'Fajitas', description: 'Steak, chicken, or shrimp with rice.', price: '$18.99', apiItem: { basePriceCents: 1899, modifierGroups: [{ options: [{ name: 'Shrimp', priceDeltaCents: 350 }] }] } }] },
  { category: 'Health Mex', items: [{ name: 'Tostada Supreme', description: 'Steak or chicken. With shrimp: $16.49.', price: '$13.99' }] },
]

test('ingredient and budget account for priced options and stated static prices', () => {
  const answer = answerMenuQuestion('shrimp under $20', sections)
  assert.deepEqual(answer.items.map(item => [item.name, item.price]), [['Tostada Supreme', '$16.49']])
  assert.equal(answerMenuQuestion('shrimp under $30', sections).items.find(item => item.name === 'Fajitas').price, '$22.49')
})

test('ordinary dollar phrasing returns budget matches without treating dollars as an ingredient', () => {
  for (const question of ['under 10 dollars', 'what can i get under 10 dollars', 'what is under $10?', 'whats undet 10 dollars']) {
    const answer = answerMenuQuestion(question, sections)
    assert.deepEqual(answer.items.map(item => item.name), ['Taco Suave'], question)
  }
})

test('a named item and a category use menu values and navigate to that category', () => {
  const named = answerMenuQuestion('What is in Taco Suave?', sections)
  assert.equal(named.items[0].description, 'Steak or chicken, lettuce and cheese.')
  assert.equal(named.items[0].href, '#/menu/original-tacos')
  assert.deepEqual(answerMenuQuestion('show favorites', sections).items.map(item => item.name), ['Fajitas'])
  assert.deepEqual(answerMenuQuestion('whats in the burritos', [{ category: 'Burritos', items: [{ name: 'Fajita Burrito', description: 'Steak or chicken', price: '$15.49' }] }]).items.map(item => item.name), ['Fajita Burrito'])
})

test('category follow-up lists all items, asks which, then shows only that item’s known details', () => {
  const burritos = [{ category: 'Burritos', items: [
    { name: 'Fajita Burrito', description: 'Steak or chicken with peppers and onions.', price: '$15.49', apiItem: {
      modifierGroups: [{ label: 'Choose one', options: [{ name: 'Steak' }, { name: 'Chicken' }] }],
    } },
    { name: 'Super Burrito', description: 'Shredded beef, beans, cheese, and guacamole.', price: '$13.49' },
    { name: 'Bravo Burrito', description: 'Chicken with beans and avocado.', price: '$13.49' },
    { name: 'Classic Burrito', description: 'Rice, beans, and cheese.', price: '$9.29' },
    { name: 'Burrito Del Mar', description: 'Grilled shrimp with rice.', price: '$15.99' },
    { name: 'Burrito Grande', description: 'Steak or chicken with rice.', price: '$13.49' },
  ] }]
  const first = answerMenuQuestion("What's in the burritos?", burritos)
  assert.equal(first.mode, 'choose')
  assert.equal(first.items.length, 6) // No five-result truncation for a category list.
  assert.match(first.text, /which one/i)
  const selected = answerMenuQuestion('the fajita one', burritos, first.nextContext)
  assert.equal(selected.mode, 'detail')
  assert.deepEqual(selected.items.map(item => item.name), ['Fajita Burrito'])
  assert.equal(selected.items[0].description, 'Steak or chicken with peppers and onions.')
  assert.deepEqual(selected.items[0].choices, [{ label: 'Choose one', options: ['Steak', 'Chicken'] }])
  assert.deepEqual(selected.nextContext.lastItem, { category: 'Burritos', id: undefined, name: 'Fajita Burrito' })
  assert.equal(answerMenuQuestion('2', burritos, first.nextContext).items[0].name, 'Super Burrito')
  assert.equal(answerMenuQuestion('which one?', burritos, first.nextContext).mode, 'choose')
  const add = answerMenuQuestion('can you add it to the cart', burritos, selected.nextContext)
  assert.equal(add.mode, 'cart-action')
  assert.equal(add.items[0].name, 'Fajita Burrito')
  assert.match(add.text, /add to cart/i)
  assert.equal(answerMenuQuestion('add the 2nd one to cart', burritos, first.nextContext).items[0].name, 'Super Burrito')
  assert.equal(answerMenuQuestion('add Classic Burrito to cart', burritos).items[0].name, 'Classic Burrito')
  assert.deepEqual(answerMenuQuestion('add it to the cart', burritos).items, [])
})

test('broad budgets show a mix of available categories', () => {
  const choices = [
    { category: 'Original Tacos', items: [
      { name: 'Taco Suave', price: '$5.25' }, { name: 'Taco Duro', price: '$5.25' },
    ] },
    { category: 'Kids Menu', items: [{ name: 'Mini Taco', price: '$9.99' }] },
    { category: 'Drinks', items: [{ name: 'Horchata', price: '$3.29' }] },
  ]
  assert.deepEqual(answerMenuQuestion('under 10 dollars', choices).items.map(item => item.name),
    ['Taco Suave', 'Mini Taco', 'Horchata', 'Taco Duro'])
  assert.deepEqual(answerMenuQuestion('food under 10 dollars', choices).items.map(item => item.name),
    ['Taco Suave', 'Mini Taco', 'Taco Duro'])
})

test('never claims dietary safety or invents current hours', () => {
  assert.equal(answerMenuQuestion('Are the tacos gluten free?', sections).items.length, 0)
  assert.match(answerMenuQuestion('Are the tacos gluten free?', sections).text, /can’t verify/i)
  assert.match(answerMenuQuestion('Are you open today?', sections).text, /don’t have verified/i)
})

test('only supplied menu entries can appear', () => {
  const available = [{ category: 'Health Mex', items: sections[2].items }]
  assert.deepEqual(answerMenuQuestion('popular tacos', available).items, [])
  assert.deepEqual(answerMenuQuestion('what is in Taco Suave?', available).items, [])
})
