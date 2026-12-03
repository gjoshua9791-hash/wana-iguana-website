import { categoryLabel, displayVariant, isLiveCategory, websiteStatus } from './website.js'

/**
 * Statistics computed from the menu catalog (no order data exists yet).
 * Pure functions: catalog in, numbers out, so they are easy to test.
 */

const median = sorted => {
  if (sorted.length === 0) return null
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

const average = values => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null)

/** Active items with the price the website shows. */
function pricedItems(items) {
  return items
    .filter(item => item.is_active)
    .map(item => ({ item, price: displayVariant(item)?.base_price_cents ?? null }))
    .filter(entry => entry.price !== null)
}

export function summary({ items, groups }) {
  const active = items.filter(item => item.is_active)
  const prices = pricedItems(items).map(entry => entry.price).sort((a, b) => a - b)
  return {
    totalItems: items.length,
    shownItems: active.length,
    hiddenItems: items.length - active.length,
    onWebsite: items.filter(item => websiteStatus(item).onWebsite).length,
    categories: new Set(items.map(item => item.category)).size,
    addonGroups: groups.length,
    addonChoices: groups.reduce((total, group) => total + group.options.length, 0),
    averagePrice: average(prices),
    medianPrice: median(prices),
  }
}

export function byCategory({ items }) {
  const map = new Map()
  for (const item of items) {
    const key = item.category ?? ''
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(item)
  }
  return [...map.entries()]
    .map(([category, list]) => {
      const prices = pricedItems(list).map(entry => entry.price)
      return {
        category,
        label: categoryLabel(category),
        live: isLiveCategory(category),
        items: list.length,
        shown: list.filter(item => item.is_active).length,
        averagePrice: average(prices),
        minPrice: prices.length ? Math.min(...prices) : null,
        maxPrice: prices.length ? Math.max(...prices) : null,
      }
    })
    .sort((a, b) => b.items - a.items || a.label.localeCompare(b.label))
}

export const PRICE_BANDS = [
  { label: 'Under $5', max: 499 },
  { label: '$5 – $9.99', max: 999 },
  { label: '$10 – $14.99', max: 1499 },
  { label: '$15 – $19.99', max: 1999 },
  { label: '$20 and up', max: Infinity },
]

export function priceBands({ items }) {
  const counts = PRICE_BANDS.map(band => ({ label: band.label, count: 0 }))
  for (const { price } of pricedItems(items)) {
    counts[PRICE_BANDS.findIndex(band => price <= band.max)].count += 1
  }
  return counts
}

export function priceExtremes({ items }, limit = 3) {
  const sorted = pricedItems(items).sort((a, b) => a.price - b.price)
  const row = ({ item, price }) => ({ id: item.id, name: item.name, category: categoryLabel(item.category), price })
  return {
    cheapest: sorted.slice(0, limit).map(row),
    priciest: sorted.slice(-limit).reverse().map(row),
  }
}

/** Items customers can customise the most (choices across all add-on groups). */
export function mostCustomizable({ items, groups }, limit = 5) {
  const optionCount = new Map(groups.map(group => [group.id, group.options.length]))
  return items
    .filter(item => item.is_active)
    .map(item => {
      const variant = displayVariant(item)
      const links = variant?.groups ?? []
      return {
        id: item.id,
        name: item.name,
        groups: links.length,
        choices: links.reduce((total, link) => total + (optionCount.get(link.group_id) ?? 0), 0),
      }
    })
    .filter(entry => entry.choices > 0)
    .sort((a, b) => b.choices - a.choices || a.name.localeCompare(b.name))
    .slice(0, limit)
}

export function addonPricing({ groups }) {
  const options = groups.flatMap(group => group.options.map(option => ({ ...option, groupName: group.name })))
  const paid = options.filter(option => option.price_delta_cents > 0)
  const priciest = paid.reduce((best, option) => (!best || option.price_delta_cents > best.price_delta_cents ? option : best), null)
  return {
    totalChoices: options.length,
    paidChoices: paid.length,
    averageUpcharge: average(paid.map(option => option.price_delta_cents)),
    priciest: priciest && { name: priciest.name, group: priciest.groupName, price: priciest.price_delta_cents },
    doublePortionChoices: options.filter(option => option.double_portion_price_delta_cents !== null).length,
  }
}

/** Things the owner probably wants to fix, most serious first. */
export function menuIssues({ items, groups }) {
  const issues = []
  const groupById = new Map(groups.map(group => [group.id, group]))

  for (const item of items) {
    if (!item.is_active) continue
    const variant = displayVariant(item)
    if (!variant) {
      issues.push({ level: 'serious', itemId: item.id, text: `${item.name} is shown on the menu but has no available default size, so the website skips it.` })
      continue
    }
    for (const link of variant.groups) {
      const group = groupById.get(link.group_id)
      if (group && link.min_select > group.options.length) {
        issues.push({ level: 'serious', itemId: item.id, text: `${item.name} requires ${link.min_select} choice(s) from "${group.name}", but that group has only ${group.options.length}. Customers could not finish ordering it.` })
      }
    }
    if (!item.description) {
      issues.push({ level: 'minor', itemId: item.id, text: `${item.name} has no description.` })
    }
  }

  const used = new Set(items.flatMap(item => item.variants.flatMap(variant => variant.groups.map(link => link.group_id))))
  for (const group of groups) {
    if (group.options.length === 0) issues.push({ level: 'warning', groupId: group.id, text: `Add-on group "${group.name}" has no choices.` })
    else if (!used.has(group.id)) issues.push({ level: 'minor', groupId: group.id, text: `Add-on group "${group.name}" is not offered on any item.` })
  }

  const rank = { serious: 0, warning: 1, minor: 2 }
  return issues.sort((a, b) => rank[a.level] - rank[b.level])
}
