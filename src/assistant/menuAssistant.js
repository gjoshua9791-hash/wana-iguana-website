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
  const match = /\b(?:under|undet|below|less than|up to|at most|maximum|max|within)\s*\$?\s*(\d+(?:\.\d{1,2})?)\b/.exec(question)
  return match ? Number(match[1]) : null
}

function firstFromEachCategory(items) {
  const seen = new Set()
  const varied = []
  for (const item of items) {
    if (seen.has(item.category)) continue
    seen.add(item.category)
    varied.push(item)
    if (varied.length === MAX_RESULTS) return varied
  }
  return [...varied, ...items.filter(item => !varied.includes(item))].slice(0, MAX_RESULTS)
}

function asResult(section, item, price = item.price) {
  return { id: item.id, name: item.name, description: item.description ?? '', price: price ?? '', category: section.category, href: `#/menu/${categoryId(section.category)}` }
}

function matchingItems(sections, predicate, priceForItem) {
  return sections.flatMap(section => section.items.filter(item => predicate(item, section)).map(item => asResult(section, item, priceForItem?.(item))))
}

function itemDetails(section, item) {
  const result = asResult(section, item)
  result.choices = (item.apiItem?.modifierGroups ?? [])
    .map(group => ({ label: group.label, options: (group.options ?? []).map(option => option.name).filter(Boolean) }))
    .filter(group => group.options.length)
  return {
    mode: 'detail',
    text: result.description
      ? `Here’s what the menu lists for ${item.name}. The description and choices may not include every ingredient.`
      : `The menu does not provide an ingredient description for ${item.name}. Please ask the restaurant for details.`,
    items: [result],
    nextContext: { lastItem: { category: section.category, id: item.id, name: item.name } },
  }
}

function findReferencedItem(sections, reference) {
  const section = sections.find(entry => entry.category === reference?.category)
  const item = section?.items.find(entry => reference.id ? entry.id === reference.id : entry.name === reference.name)
  return item ? { section, item } : null
}

function categoryChoice(section) {
  return {
    mode: 'choose',
    text: `The available ${section.category} are listed below. Which one would you like to know about? You can reply with its name or number.`,
    items: section.items.map(item => asResult(section, item)),
    nextContext: { category: section.category },
  }
}

function chosenItem(question, section) {
  const numeric = /^(?:the\s+)?(?:number\s*|option\s*|#\s*)?(\d+)(?:st|nd|rd|th)?(?:\s|$)/.exec(question)
  const ordinal = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'].findIndex(word => new RegExp(`\\b${word}\\b`).test(question))
  const index = numeric ? Number(numeric[1]) - 1 : ordinal
  if (index >= 0 && index < section.items.length) return section.items[index]
  const exact = section.items.find(item => question.includes(item.name.toLowerCase()))
  if (exact) return exact
  const matches = section.items.filter(item => item.name.toLowerCase().split(/[^a-z0-9]+/)
    .some(word => word.length > 3 && !/^(?:burrito|taco|quesadilla|chicken|grilled)$/.test(word) && new RegExp(`\\b${word}\\b`).test(question)))
  return matches.length === 1 ? matches[0] : null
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
export function answerMenuQuestion(input, sections, context = null) {
  const question = String(input).trim().toLowerCase()
  if (!question) return { text: 'Ask me about a menu item, category, price, or ingredient mentioned in a description.', items: [] }

  if (/\b(allerg(?:y|ies|ic|en)|gluten[ -]?free|celiac|nut[ -]?free|dairy[ -]?free|vegan|vegetarian|halal|kosher)\b/.test(question)) {
    return { text: 'I can’t verify ingredients, preparation, or dietary safety from the menu descriptions. Please ask the restaurant directly before ordering.', items: [] }
  }
  if (/\b(hours?|open|close[ds]?|today|available|availability|delivery|pickup|address|location|phone)\b/.test(question)) {
    return { text: 'I don’t have verified current hours, availability, or service details. Please contact the restaurant using the information in the site footer.', items: [] }
  }

  if (/\b(add|put)\b.*\b(cart|order)\b/.test(question)) {
    const namedSection = sections.find(entry => entry.items.some(item => question.includes(item.name.toLowerCase())))
    const namedItem = namedSection?.items.find(item => question.includes(item.name.toLowerCase()))
    let found = namedItem ? { section: namedSection, item: namedItem } : null
    if (!found && context?.category) {
      const section = sections.find(entry => entry.category === context.category)
      const reference = question.replace(/^(?:add|put)\s+/, '').replace(/\s+(?:to|in)\s+(?:the\s+)?(?:cart|order).*$/, '')
      const item = section && chosenItem(reference, section)
      if (item) found = { section, item }
    }
    if (!found) found = findReferencedItem(sections, context?.lastItem)
    if (!found) return { text: 'Choose a menu item first, then I can help you add it to the cart.', items: [] }
    return {
      mode: 'cart-action',
      text: `Select Add to cart for ${found.item.name} below. You can confirm any required choices before it goes into your cart.`,
      items: [asResult(found.section, found.item)],
      nextContext: { lastItem: { category: found.section.category, id: found.item.id, name: found.item.name } },
    }
  }

  if (context?.category && moneyLimit(question) === null) {
    const pendingSection = sections.find(section => section.category === context.category)
    if (pendingSection) {
      const selected = chosenItem(question, pendingSection)
      if (selected) return itemDetails(pendingSection, selected)
      const newCategory = CATEGORY_WORDS.find(([, pattern]) => pattern.test(question))?.[0]
      if (!newCategory || newCategory === context.category) return categoryChoice(pendingSection)
    }
  }

  const category = CATEGORY_WORDS.find(([, pattern]) => pattern.test(question))?.[0]
  const limit = moneyLimit(question)
  const wantsPopular = /\b(popular|recommend|suggest|best)\b/.test(question)
  const wantsList = /\b(menu|categories|sections|options|have|show|list|recommend|suggest|popular|under|below)\b/.test(question)
  const foodOnly = /\b(food|meals?|eat)\b/.test(question)

  if (/\b(categories|sections)\b/.test(question) && !category) {
    return { text: `You can browse ${sections.map(section => section.category).join(', ')}. Ask me about a category or a dish.`, items: [] }
  }

  // A named dish takes precedence over a broad category or ingredient search.
  const namedSection = sections.find(section => section.items.some(item => question.includes(item.name.toLowerCase())))
  const namedItem = namedSection?.items.find(item => question.includes(item.name.toLowerCase()))
  if (namedItem) return itemDetails(namedSection, namedItem)

  const terms = question.replace(/\$?\d+(?:\.\d+)?/g, ' ').match(/[a-z]+/g)?.filter(word => word.length > 2 && !STOP_WORDS.has(word) && !CATEGORY_WORDS.some(([, pattern]) => pattern.test(word)) && !['under', 'undet', 'below', 'less', 'than', 'most', 'maximum', 'max', 'within', 'price', 'prices', 'cost', 'much', 'dollar', 'dollars', 'buck', 'bucks', 'get', 'whats', 'tell', 'popular', 'recommend', 'suggest', 'best', 'item', 'items', 'dish', 'dishes', 'food', 'meal', 'meals', 'eat', 'something', 'looking', 'find', 'want', 'like', 'any', 'more', 'about'].includes(word)) ?? []
  const search = terms.join(' ')
  if (category && !terms.length && limit === null && !wantsPopular) {
    const section = sections.find(entry => entry.category === category)
    if (section) return categoryChoice(section)
  }
  const filtered = filterMenuItems(foodOnly && !category ? sections.filter(section => !['Drinks', 'Beer'].includes(section.category)) : sections, { category: category ?? 'all' })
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
    const shown = limit !== null && !category && !terms.length ? firstFromEachCategory(results) : results.slice(0, MAX_RESULTS)
    return { text: `I found ${results.length} ${results.length === 1 ? 'item' : 'items'} in the menu. Showing ${shown.length}; other customizations may change the total.`, items: shown }
  }
  if (category || limit !== null || terms.length) return { text: 'I couldn’t find a matching item in the menu data currently available. Try another dish, ingredient, category, or price limit.', items: [] }
  return { text: 'I can help explore the menu. Try “shrimp under $20,” “popular tacos,” or “What is in the Fajita Burrito?”', items: [] }
}
