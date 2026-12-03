/** Prices are stored as whole cents (525 = $5.25). These convert at the edges only. */

export function formatCents(cents) {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return '—'
  return `$${(cents / 100).toFixed(2)}`
}

/**
 * Parse what the owner typed ("12", "12.5", "$12.50") into cents.
 * Returns null for anything that is not a valid, non-negative price.
 */
export function dollarsToCents(input) {
  const cleaned = String(input ?? '').trim().replace(/^\$/, '').replace(/,/g, '')
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(cleaned)) return null
  const [whole, fraction = ''] = cleaned.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

export const centsToInput = cents => (cents === null || cents === undefined ? '' : (cents / 100).toFixed(2))
