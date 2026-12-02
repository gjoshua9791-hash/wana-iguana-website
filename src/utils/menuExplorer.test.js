import test from 'node:test'
import assert from 'node:assert/strict'
import { menu } from '../data/menu.js'
import { filterMenuItems, menuWithCategory } from './menuExplorer.js'

test('category, price, and popular filters work together', () => {
  const sections = filterMenuItems(menu, { category: 'Burritos', maxPrice: '15', popularOnly: true })
  assert.deepEqual(sections.map(section => section.category), ['Burritos'])
  assert.deepEqual(sections[0].items.map(item => item.name), ['Super Burrito', 'Burrito Grande'])
})

test('existing category search still works and incompatible filters yield no matches', () => {
  const sections = filterMenuItems(menu, { search: 'Original Tacos' })
  assert.deepEqual(sections.map(section => section.category), ['Original Tacos'])
  assert.equal(sections[0].items.length, 5)
  assert.deepEqual(filterMenuItems(menu, { search: 'horchata', category: 'Burritos' }), [])
})

test('price limits exclude items without a valid price', () => {
  const sample = [{ category: 'Sample', items: [{ name: 'No price' }, { name: 'Priced', price: '$9.99' }] }]
  const sections = filterMenuItems(sample, { maxPrice: '10' })
  assert.deepEqual(sections[0].items.map(item => item.name), ['Priced'])
})

test('database burritos replace static items and retain only local presentation metadata', () => {
  const api = { status: 'success', items: [{
    id: 'super-burrito', name: 'Super Burrito', description: 'Updated in Supabase',
    basePriceCents: 1449, modifierGroups: [{ id: 'burrito-protein', options: [{ id: 'steak', name: 'Steak', priceDeltaCents: 0 }] }],
  }] }
  const reconciled = menuWithCategory(menu, api, 'Burritos')
  const burritos = reconciled.find(section => section.category === 'Burritos')
  assert.equal(burritos.items.length, 1)
  assert.equal(burritos.items[0].price, '$14.49')
  assert.equal(burritos.items[0].description, 'Updated in Supabase')
  assert.equal(burritos.items[0].popular, true)
  assert.equal(burritos.items[0].apiItem.modifierGroups[0].options[0].name, 'Steak')
  assert.equal(filterMenuItems(reconciled, { category: 'Burritos', maxPrice: '15' })[0].items.length, 1)
  assert.deepEqual(menuWithCategory(menu, { status: 'error', items: [] }, 'Burritos')
    .find(section => section.category === 'Burritos').items, [])
})
