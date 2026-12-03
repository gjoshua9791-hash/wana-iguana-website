import { useState } from 'react'
import { categoryLabel } from '../lib/website.js'

const NEW = '__new__'

export function toCategorySlug(text) {
  return String(text).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
}

/** Pick an existing category, or type a new one (saved as e.g. "side-orders"). */
export default function CategoryField({ id, value, categories, onChange }) {
  const [creating, setCreating] = useState(value !== '' && !categories.includes(value))
  const [typed, setTyped] = useState(creating ? categoryLabel(value) : '')

  return (
    <div className="categoryField">
      <select id={id} value={creating ? NEW : value} required
        onChange={event => {
          if (event.target.value === NEW) {
            setCreating(true)
            onChange(toCategorySlug(typed))
          } else {
            setCreating(false)
            onChange(event.target.value)
          }
        }}>
        <option value="" disabled>Choose a category…</option>
        {categories.map(slug => <option key={slug} value={slug}>{categoryLabel(slug)}</option>)}
        <option value={NEW}>+ New category…</option>
      </select>
      {creating && (
        <input aria-label="New category name" placeholder="e.g. Side Orders" value={typed} required autoFocus
          onChange={event => { setTyped(event.target.value); onChange(toCategorySlug(event.target.value)) }} />
      )}
    </div>
  )
}
