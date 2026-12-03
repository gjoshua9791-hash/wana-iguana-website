import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { createTestDb } from '../test-support/testServer.js'
import { loadCatalog } from '../server/catalog.js'
import * as stats from '../src/lib/stats.js'
import { dollarsToCents, formatCents } from '../src/lib/money.js'
import { websiteStatus } from '../src/lib/website.js'

let catalog
before(async () => {
  const db = await createTestDb()
  catalog = await loadCatalog(db)
  await db.pg.close()
})

test('summary counts the seeded menu', () => {
  const s = stats.summary(catalog)
  assert.equal(s.totalItems, 25)
  assert.equal(s.shownItems, 25)
  assert.equal(s.hiddenItems, 0)
  assert.equal(s.categories, 4)
  assert.equal(s.onWebsite, 25)
  assert.equal(s.addonGroups, 22)
})

test('category breakdown matches the database and flags live categories', () => {
  const rows = stats.byCategory(catalog)
  const burritos = rows.find(r => r.category === 'burritos')
  assert.equal(burritos.items, 7)
  assert.equal(burritos.live, true)
  assert.equal(burritos.minPrice, 929)
  assert.equal(burritos.maxPrice, 1599)
  assert.equal(rows.find(r => r.category === 'kids-menu').live, true)
})

test('price bands add up to the number of priced items', () => {
  const total = stats.priceBands(catalog).reduce((sum, band) => sum + band.count, 0)
  assert.equal(total, 25)
})

test('extremes find the cheapest and priciest items', () => {
  const { cheapest, priciest } = stats.priceExtremes(catalog)
  assert.equal(cheapest[0].price, 525)
  assert.equal(priciest[0].name, 'Shrimp Cocktail')
})

test('issues: a shown item with no available default size is flagged as serious', () => {
  const broken = structuredClone(catalog)
  broken.items[0].variants.forEach(v => { v.is_active = false })
  const issues = stats.menuIssues(broken)
  assert.equal(issues[0].level, 'serious')
  assert.equal(issues[0].itemId, broken.items[0].id)
  assert.equal(websiteStatus(broken.items[0]).onWebsite, false)
})

test('issues: a required add-on group with too few choices is flagged', () => {
  const broken = structuredClone(catalog)
  const taco = broken.items.find(i => i.id === 'taco-suave')
  broken.groups.find(g => g.id === taco.variants[0].groups[0].group_id).options = []
  assert.ok(stats.menuIssues(broken).some(i => i.itemId === 'taco-suave' && /could not finish/.test(i.text)))
})

test('dollar input is converted to cents exactly', () => {
  assert.equal(dollarsToCents('12'), 1200)
  assert.equal(dollarsToCents('12.5'), 1250)
  assert.equal(dollarsToCents('$5.25'), 525)
  assert.equal(dollarsToCents('0.07'), 7)
  assert.equal(dollarsToCents('1,234.00'), 123400)
  for (const bad of ['', '-1', 'abc', '1.234', '12.']) assert.equal(dollarsToCents(bad), null, bad)
  assert.equal(formatCents(525), '$5.25')
})
