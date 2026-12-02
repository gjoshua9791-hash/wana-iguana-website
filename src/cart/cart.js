import { doubleMeatOffered } from '../utils/configurePrice.js'

export function basePrice(item) {
  if (item.apiItem) return item.apiItem.basePriceCents
  const match = /^\$(\d+)\.(\d{2})$/.exec(item.price ?? '')
  return match ? Number(match[1]) * 100 + Number(match[2]) : null
}

export function configureItem(item, selections = {}, doubles = {}) {
  let cents = basePrice(item)
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('Price unavailable.')
  const options = []
  const configuration = []
  for (const group of item.apiItem?.modifierGroups ?? []) {
    const ids = [...new Set(selections[group.id] ?? [])].sort()
    if (ids.length < group.minSelect || ids.length > group.maxSelect) {
      throw new Error(`Please select ${group.minSelect === group.maxSelect ? group.minSelect : `${group.minSelect}–${group.maxSelect}`} option(s) for ${group.label}.`)
    }
    for (const id of ids) {
      const option = group.options.find(o => o.id === id)
      if (!option) throw new Error('This option is unavailable.')
      cents += option.priceDeltaCents
      options.push(`${group.label}: ${option.name}`)
    }
    const doubled = Boolean(doubles[group.id] && ids.length === 1 && doubleMeatOffered(group, ids[0]))
    if (doubled) {
      cents += group.doubleMeat.priceDeltaCents
      options.push('Double meat')
    }
    configuration.push([group.id, ids, doubled])
  }
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('Price unavailable.')
  const id = item.apiItem?.id ?? item.id ?? `static:${item.name}`
  const key = JSON.stringify([id, item.apiItem?.variantId ?? '', configuration, cents])
  return { key, name: item.apiItem?.name ?? item.name, options, unitCents: cents, quantity: 1, note: item.cartNote ?? '' }
}

export function addLine(lines, line) {
  const existing = lines.find(entry => entry.key === line.key)
  return existing ? lines.map(entry => entry.key === line.key ? { ...entry, quantity: entry.quantity + 1 } : entry) : [...lines, line]
}

export function cartSubtotal(lines) {
  return lines.reduce((total, line) => total + line.unitCents * line.quantity, 0)
}
