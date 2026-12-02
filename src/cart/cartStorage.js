const STORAGE_KEY = 'wana-iguana-cart-v1'

export function readCart(storage) {
  try {
    const lines = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(lines)) return []
    return lines.filter(line => line && typeof line.key === 'string' && typeof line.name === 'string' &&
      typeof line.note === 'string' && Array.isArray(line.options) && line.options.every(option => typeof option === 'string') &&
      Number.isSafeInteger(line.unitCents) && line.unitCents >= 0 &&
      Number.isSafeInteger(line.quantity) && line.quantity > 0)
  } catch { return [] }
}

export function saveCart(storage, lines) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(lines)) } catch { /* Browsing still works if storage is blocked. */ }
}
