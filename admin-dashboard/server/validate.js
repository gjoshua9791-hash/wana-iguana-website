/**
 * Input checks for everything the dashboard writes.
 *
 * They mirror the database's own constraints (prices >= 0, max_select >= 1 and
 * >= min_select, ...) so the owner gets a clear message instead of a raw
 * database error. The database constraints still apply as the final guard.
 */

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export const badRequest = (message, details) => new AppError(400, 'invalid_input', message, details)
export const notFound = what => new AppError(404, 'not_found', `${what} was not found. It may have been deleted already; refresh the page.`)
export const conflict = message => new AppError(409, 'conflict', message)

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_PRICE_CENTS = 1_000_000 // $10,000: a guard against typing cents into a dollars field.

/** Turn a display name into a URL-safe id, e.g. "Taco Del Mar!" -> "taco-del-mar". */
export function slugify(text) {
  const slug = String(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return slug || 'item'
}

export function isSlug(value) {
  return typeof value === 'string' && value.length <= 80 && SLUG.test(value)
}

function text(value, label, { max = 120, required = true } = {}) {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    if (required) throw badRequest(`${label} is required.`)
    return null
  }
  if (typeof value !== 'string') throw badRequest(`${label} must be text.`)
  const trimmed = value.trim()
  if (trimmed.length > max) throw badRequest(`${label} must be ${max} characters or fewer.`)
  return trimmed
}

function cents(value, label, { nullable = false } = {}) {
  if (value === null || value === undefined || value === '') {
    if (nullable) return null
    throw badRequest(`${label} is required.`)
  }
  if (!Number.isInteger(value) || value < 0 || value > MAX_PRICE_CENTS) {
    throw badRequest(`${label} must be a price between $0.00 and $${(MAX_PRICE_CENTS / 100).toLocaleString('en-US')}.`)
  }
  return value
}

function int(value, label, { min = -100000, max = 100000 } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw badRequest(`${label} must be a whole number between ${min} and ${max}.`)
  }
  return value
}

function bool(value, label) {
  if (typeof value !== 'boolean') throw badRequest(`${label} must be true or false.`)
  return value
}

function category(value) {
  const c = text(value, 'Category', { max: 60 })
  if (!isSlug(c)) throw badRequest('Category must use lowercase letters, numbers and dashes, like "burritos" or "kids-menu".')
  return c
}

/** Keep only known fields, check each one, and require at least one. */
function pick(body, checks) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('Expected a JSON object.')
  const unknown = Object.keys(body).filter(key => !(key in checks))
  if (unknown.length) throw badRequest(`Unknown field(s): ${unknown.join(', ')}.`)
  const out = {}
  for (const [key, check] of Object.entries(checks)) {
    if (key in body) out[key] = check(body[key])
  }
  return out
}

function requireSome(fields) {
  if (Object.keys(fields).length === 0) throw badRequest('Nothing to change.')
  return fields
}

// ---- menu_item ------------------------------------------------------------

const itemFields = {
  name: v => text(v, 'Name'),
  description: v => text(v, 'Description', { max: 1000, required: false }),
  category,
  sort_order: v => int(v, 'Position'),
  is_active: v => bool(v, 'Shown on menu'),
}

export function newItemInput(body) {
  const fields = pick(body, {
    ...itemFields,
    price_cents: v => cents(v, 'Price'),
    variant_name: v => text(v, 'Size/version name', { max: 60 }),
    copy_addons_from: v => {
      if (v === null || v === '') return null
      if (!isSlug(v)) throw badRequest('Choose a valid item to copy add-ons from.')
      return v
    },
  })
  if (!('name' in fields)) throw badRequest('Name is required.')
  if (!('category' in fields)) throw badRequest('Category is required.')
  if (!('price_cents' in fields)) throw badRequest('Price is required.')
  return {
    description: null,
    is_active: true,
    variant_name: 'Base',
    copy_addons_from: null,
    ...fields,
  }
}

export const itemPatchInput = body => requireSome(pick(body, itemFields))

export function reorderInput(body) {
  const fields = pick(body, {
    category,
    ids: v => {
      if (!Array.isArray(v) || v.length === 0 || v.length > 500 || !v.every(isSlug)) {
        throw badRequest('ids must be a list of item ids.')
      }
      if (new Set(v).size !== v.length) throw badRequest('ids must not repeat.')
      return v
    },
  })
  if (!fields.category || !fields.ids) throw badRequest('category and ids are required.')
  return fields
}

// ---- item_variant -----------------------------------------------------------

const variantFields = {
  name: v => text(v, 'Size/version name', { max: 60 }),
  base_price_cents: v => cents(v, 'Price'),
  is_active: v => bool(v, 'Available'),
}

export function newVariantInput(body) {
  const fields = pick(body, variantFields)
  if (!('name' in fields)) throw badRequest('Size/version name is required.')
  if (!('base_price_cents' in fields)) throw badRequest('Price is required.')
  return { is_active: true, ...fields }
}

export const variantPatchInput = body => requireSome(pick(body, variantFields))

// ---- variant_modifier_group (which add-on groups an item offers) -------------

export function linkInput(body) {
  const fields = pick(body, {
    min_select: v => int(v, 'Minimum choices', { min: 0, max: 50 }),
    max_select: v => int(v, 'Maximum choices', { min: 1, max: 50 }),
    sort_order: v => int(v, 'Position'),
    double_meat_price_delta_cents: v => cents(v, 'Double meat price', { nullable: true }),
  })
  const link = { min_select: 0, max_select: 1, sort_order: 0, double_meat_price_delta_cents: null, ...fields }
  if (link.max_select < link.min_select) throw badRequest('Maximum choices cannot be less than minimum choices.')
  return link
}

// ---- modifier_group / modifier_option ----------------------------------------

const groupFields = {
  name: v => text(v, 'Group name', { max: 80 }),
  label: v => text(v, 'Customer prompt', { max: 80 }),
}

export function newGroupInput(body) {
  const fields = pick(body, groupFields)
  if (!fields.name || !fields.label) throw badRequest('Group name and customer prompt are required.')
  return fields
}

export const groupPatchInput = body => requireSome(pick(body, groupFields))

const optionFields = {
  name: v => text(v, 'Choice name', { max: 80 }),
  price_delta_cents: v => cents(v, 'Extra charge'),
  sort_order: v => int(v, 'Position'),
  double_meat_available: v => bool(v, 'Double meat available'),
  double_portion_price_delta_cents: v => cents(v, 'Double portion price', { nullable: true }),
}

export function newOptionInput(body) {
  const fields = pick(body, optionFields)
  if (!fields.name) throw badRequest('Choice name is required.')
  return { price_delta_cents: 0, double_meat_available: false, double_portion_price_delta_cents: null, ...fields }
}

export const optionPatchInput = body => requireSome(pick(body, optionFields))
