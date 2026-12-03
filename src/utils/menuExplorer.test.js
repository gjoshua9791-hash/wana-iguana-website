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

test('Favorites use API items and keep their own loading, error and filtered states', () => {
  const api = { status: 'success', items: [{
    id: 'quesadilla-deluxe', name: 'Quesadilla Deluxe', description: 'Fresh description',
    basePriceCents: 1049, modifierGroups: [{ id: 'addon', minSelect: 0, maxSelect: 1,
      options: [{ id: 'steak', name: 'Steak', priceDeltaCents: 299 }] }],
  }] }
  const loaded = menuWithCategory(menu, api, 'Favorites')
  const favorites = loaded.find(section => section.category === 'Favorites')
  assert.equal(favorites.items.length, 1)
  assert.equal(favorites.items[0].popular, true)
  assert.equal(favorites.items[0].description, 'Fresh description')
  assert.equal(favorites.items[0].price, '$10.49')
  assert.equal(favorites.items[0].apiItem.modifierGroups[0].id, 'addon')
  assert.deepEqual(filterMenuItems(loaded, { search: 'quesadilla', category: 'Favorites', maxPrice: '15' })
    .flatMap(section => section.items).map(item => item.id), ['quesadilla-deluxe'])
  for (const status of ['loading', 'empty', 'error']) {
    const unavailable = menuWithCategory(menu, { status, items: [] }, 'Favorites')
    assert.deepEqual(unavailable.find(section => section.category === 'Favorites').items, [])
    assert.equal(unavailable.find(section => section.category === 'Burritos').items.length,
      menu.find(section => section.category === 'Burritos').items.length)
  }
})

test('Kids Menu uses API items, prices, and choices without showing stale static meals', () => {
  const api = { status: 'success', items: [{
    id: 'kids-mini-quesadilla', name: '#3 Mini Cheese Quesadilla',
    description: 'Updated kids meal description', basePriceCents: 1099,
    modifierGroups: [{ id: 'kids-side', minSelect: 1, maxSelect: 1,
      options: [{ id: 'kids-side-fries', name: 'Fries', priceDeltaCents: 99 }] }],
  }] }
  const loaded = menuWithCategory(menu, api, 'Kids Menu')
  const kids = loaded.find(section => section.category === 'Kids Menu')
  assert.deepEqual(kids.items.map(item => item.id), ['kids-mini-quesadilla'])
  assert.equal(kids.items[0].description, 'Updated kids meal description')
  assert.equal(kids.items[0].price, '$10.99')
  assert.equal(kids.items[0].apiItem.modifierGroups[0].options[0].name, 'Fries')
  assert.deepEqual(filterMenuItems(loaded, { category: 'Kids Menu', maxPrice: '10' }), [])
  for (const status of ['loading', 'empty', 'error']) {
    assert.deepEqual(menuWithCategory(menu, { status, items: [] }, 'Kids Menu')
      .find(section => section.category === 'Kids Menu').items, [])
  }
})
