/** Return the one allowed second-portion charge for a selected option. */
export function doubleCharge(group, selectedOptionId) {
  const option = group?.options?.find(entry => entry.id === selectedOptionId)
  if (!option) return null
  // Per-option pricing takes precedence even if a legacy group charge exists.
  if (option.doublePortion != null) {
    return { priceDeltaCents: option.doublePortion.priceDeltaCents, label: 'Double this' }
  }
  if (group.doubleMeat != null && option.doubleMeatAvailable === true) {
    return { priceDeltaCents: group.doubleMeat.priceDeltaCents, label: 'Double meat' }
  }
  return null
}

/** Legacy taco helper retained for existing taco tests and callers. */
export function doubleMeatOffered(group, selectedOptionId) {
  return Boolean(group?.doubleMeat && group.options?.find(o => o.id === selectedOptionId)?.doubleMeatAvailable)
}

export function doubleMeatAfterSelect(group, optionId, currentDoubleMeat) {
  return doubleMeatOffered(group, optionId) ? currentDoubleMeat : false
}

/** The live card, dialog and cart all use this same integer-cents calculation. */
export function configuredMenuPriceCents(apiItem, selections = {}, doubles = {}) {
  const base = apiItem?.basePriceCents
  if (!Number.isSafeInteger(base) || base < 0) return null
  let total = base
  for (const group of apiItem.modifierGroups ?? []) {
    const ids = [...new Set(selections[group.id] ?? [])]
    for (const id of ids) {
      const option = group.options?.find(entry => entry.id === id)
      if (option) total += option.priceDeltaCents
    }
    if (ids.length === 1 && doubles[group.id]) {
      total += doubleCharge(group, ids[0])?.priceDeltaCents ?? 0
    }
  }
  return total
}

/** Compatibility helper for the single-group Original Tacos price tests. */
export function configuredPriceCents(group, basePriceCents, selectedOptionId, doubleChecked) {
  const apiItem = { basePriceCents, modifierGroups: group ? [group] : [] }
  const selections = group && selectedOptionId ? { [group.id]: [selectedOptionId] } : {}
  const doubles = group ? { [group.id]: doubleChecked } : {}
  return configuredMenuPriceCents(apiItem, selections, doubles)
}
