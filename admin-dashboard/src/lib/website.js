/**
 * What the public food website does with menu data, so the dashboard can warn
 * the owner when a change will not show up there.
 *
 * The food website reads these categories live from Supabase
 * (see src/App.jsx in the main site: useMenuCategory(...)). Kids Menu is
 * listed because its website connection is being added separately. Every other
 * category on the public site still comes from its built-in menu file, so
 * database changes to them are saved but not shown until the site is updated.
 * If the website starts reading another category from the database, add it here.
 */
export const LIVE_CATEGORIES = ['original-tacos', 'burritos', 'favorites', 'kids-menu']

const LABELS = {
  'original-tacos': 'Original Tacos',
  burritos: 'Burritos',
  favorites: 'Favorites',
  'kids-menu': 'Kids Menu',
}

export function categoryLabel(slug) {
  if (!slug) return 'No category'
  return LABELS[slug] ?? slug.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}

export const isLiveCategory = slug => LIVE_CATEGORIES.includes(slug)

/** The variant whose price the website shows: the active default one. */
export function displayVariant(item) {
  return item.variants.find(variant => variant.is_default && variant.is_active) ?? null
}

/**
 * Why an item is (or is not) on the public website right now.
 * Returns { onWebsite: boolean, reason: string | null }.
 */
export function websiteStatus(item) {
  if (!item.is_active) return { onWebsite: false, reason: 'Hidden from the menu' }
  if (!displayVariant(item)) return { onWebsite: false, reason: 'No available default size, so the website skips it' }
  if (!isLiveCategory(item.category)) return { onWebsite: false, reason: `The website does not read "${categoryLabel(item.category)}" from the database yet` }
  return { onWebsite: true, reason: null }
}
