import { filterMenuItems } from '../utils/menuExplorer.js'
import { categoryId } from '../utils/categoryId.js'
import { formatCents } from '../utils/formatPrice.js'

const MAX_RESULTS = 5
const STOP_WORDS = new Set(['a', 'an', 'and', 'are', 'can', 'do', 'does', 'for', 'have', 'i', 'in', 'is', 'it', 'me', 'menu', 'of', 'on', 'please', 'show', 'some', 'the', 'there', 'to', 'what', 'which', 'with', 'you', 'your'])
const CATEGORY_WORDS = [
  ['Original Tacos', /\btacos?\b/],
  ['Burritos', /\bburritos?\b/],
  ['Favorites', /\bfavorites?\b/],
  ['Kids Menu', /\b(kids?|children)\b/],
  ['Combinations', /\b(combos?|combinations?)\b/],
  ['Health Mex', /\b(health mex|salads?)\b/],
  ['Wana Breakfasts', /\b(breakfasts?|eggs?)\b/],
  ['Wana Specials', /\b(specials?)\b/],
  ['Side Orders', /\b(sides?)\b/],
  ['Drinks', /\b(drinks?|beverages?|sodas?)\b/],
  ['Beer', /\bbeers?\b/],
]

function moneyLimit(question) {
  const match = /\b(?:under|below|less than|up to|at most|maximum|max|within)\s*\$?\s*(\d+(?:\.\d{1,2})?)\b/.exec(question)
  return match ? Number(match[1]) : null
}

function asResult(section, item, price = item.price) {
  return { name: item.name, description: item.description ?? '', price: price ?? '', category: section.category, href: `#/menu/${categoryId(section.category)}` }
}

function matchingItems(sections, predicate, priceForItem) {
  return sections.flatMap(section => section.items.filter(item => predicate(item, section)).map(item => asResult(section, item, priceForItem?.(item))))
}

/** When an ingredient is an extra-cost choice, use its price for budget checks. */
function contextualPrice(item, terms) {
  const base = item.apiItem?.basePriceCents ?? Math.round(Number(item.price?.replace('$', '')) * 100)
  if (!Number.isFinite(base)) return { cents: NaN, label: '' }
  let cents = base
  for (const term of terms) {
    const options = item.apiItem?.modifierGroups?.flatMap(group => group.options ?? []) ?? []
    const matching = options.filter(option => option.name?.toLowerCase().includes(term))
    if (matching.length) {
      cents = Math.max(cents, base + Math.min(...matching.map(option => option.priceDeltaCents ?? 0)))
    } else {
      // Static descriptions sometimes state a separate price for a named choice.
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const stated = new RegExp(`\\bwith\\s+${escaped}\\s*:\\s*\\$(\\d+(?:\\.\\d{1,2})?)`, 'i').exec(item.description ?? '')
      if (stated) cents = Math.max(cents, Math.round(Number(stated[1]) * 100))
    }
  }
  return { cents, label: formatCents(cents) }
}

/** Return only facts present in the supplied, reconciled menu. No generated claims. */
export function answerMenuQuestion(input, sections) {
  const question = String(input).trim().toLowerCase()
  if (!question) return { text: 'Ask me about a menu item, category, price, or ingredient mentioned in a description.', items: [] }

  if (/\b(allerg(?:y|ies|ic|en)|gluten[ -]?free|celiac|nut[ -]?free|dairy[ -]?free|vegan|vegetarian|halal|kosher)\b/.test(question)) {
    return { text: 'I can’t verify ingredients, preparation, or dietary safety from the menu descriptions. Please ask the restaurant directly before ordering.', items: [] }
  }
  if (/\b(hours?|open|close[ds]?|today|available|availability|delivery|pickup|address|location|phone)\b/.test(question)) {
    return { text: 'I don’t have verified current hours, availability, or service details. Please contact the restaurant using the information in the site footer.', items: [] }
  }

  const category = CATEGORY_WORDS.find(([, pattern]) => pattern.test(question))?.[0]
  const limit = moneyLimit(question)
  const wantsPopular = /\b(popular|recommend|suggest|best)\b/.test(question)
  const wantsList = /\b(menu|categories|sections|options|have|show|list|recommend|suggest|popular|under|below)\b/.test(question)

  if (/\b(categories|sections)\b/.test(question) && !category) {
    return { text: `You can browse ${sections.map(section => section.category).join(', ')}. Ask me about a category or a dish.`, items: [] }
  }

  // A named dish takes precedence over a broad category or ingredient search.
  const named = matchingItems(sections, item => question.includes(item.name.toLowerCase()))
  if (named.length) return { text: 'Here’s the menu entry I found. Prices shown are base prices; customization may change the total.', items: named.slice(0, MAX_RESULTS) }

  const terms = question.replace(/\$?\d+(?:\.\d+)?/g, ' ').match(/[a-z]+/g)?.filter(word => word.length > 2 && !STOP_WORDS.has(word) && !CATEGORY_WORDS.some(([, pattern]) => pattern.test(word)) && !['under', 'below', 'less', 'than', 'most', 'maximum', 'max', 'within', 'price', 'prices', 'cost', 'much', 'dollar', 'dollars', 'buck', 'bucks', 'get', 'popular', 'recommend', 'suggest', 'best', 'item', 'items', 'dish', 'dishes', 'food', 'something', 'looking', 'find', 'want', 'like', 'any', 'more', 'about'].includes(word)) ?? []
  const search = terms.join(' ')
  const filtered = filterMenuItems(sections, { category: category ?? 'all' })
  let results = matchingItems(filtered, item =>
    (!terms.length || terms.every(term => `${item.name} ${item.description ?? ''} ${item.apiItem?.modifierGroups?.flatMap(group => group.options?.map(option => option.name) ?? []).join(' ') ?? ''}`.toLowerCase().includes(term))) &&
    (limit === null || contextualPrice(item, terms).cents <= Math.round(limit * 100)),
  item => contextualPrice(item, terms).label)

  // A recommendation can use the locally marked popular entries within constraints.
  if (wantsPopular && !search) {
    const popular = matchingItems(filtered, item => item.popular === true &&
      (limit === null || contextualPrice(item, terms).cents <= Math.round(limit * 100)))
    if (popular.length) results = popular
  }
  if (results.length && (category || limit !== null || terms.length || wantsPopular || wantsList)) {
    return { text: `I found ${results.length} ${results.length === 1 ? 'item' : 'items'} in the menu. Showing ${Math.min(results.length, MAX_RESULTS)}; other customizations may change the total.`, items: results.slice(0, MAX_RESULTS) }
  }
  if (category || limit !== null || terms.length) return { text: 'I couldn’t find a matching item in the menu data currently available. Try another dish, ingredient, category, or price limit.', items: [] }
  return { text: 'I can help explore the menu. Try “shrimp under $20,” “popular tacos,” or “What is in the Fajita Burrito?”', items: [] }
}
