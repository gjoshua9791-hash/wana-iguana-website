import { useState } from 'react'
import { del, patch, post } from '../lib/api.js'
import { formatCents, dollarsToCents } from '../lib/money.js'
import { categoryLabel, displayVariant, isLiveCategory, websiteStatus } from '../lib/website.js'
import { Badge, ConfirmDialog, Modal, Toggle } from '../components/ui.jsx'
import CategoryField from '../components/CategoryField.jsx'
import ItemEditor from './ItemEditor.jsx'

export default function MenuPage({ catalog, run }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [status, setStatus] = useState('all')
  const [editingId, setEditingId] = useState(null)
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const categories = [...new Set(catalog.items.map(item => item.category).filter(Boolean))]
  const term = search.trim().toLowerCase()
  const visible = catalog.items.filter(item =>
    (category === 'all' || item.category === category) &&
    (status === 'all' || (status === 'shown' ? item.is_active : !item.is_active)) &&
    (!term || item.name.toLowerCase().includes(term) || (item.description ?? '').toLowerCase().includes(term)))

  const sections = categories
    .concat(catalog.items.some(item => !item.category) ? [null] : [])
    .map(slug => ({ slug, items: visible.filter(item => item.category === slug) }))
    .filter(section => section.items.length > 0)

  async function move(item, direction) {
    const ids = catalog.items.filter(other => other.category === item.category).map(other => other.id)
    const from = ids.indexOf(item.id)
    const to = from + direction
    if (to < 0 || to >= ids.length) return
    ;[ids[from], ids[to]] = [ids[to], ids[from]]
    await run(() => post('/items/reorder', { category: item.category, ids }))
  }

  async function confirmDelete() {
    setBusy(true)
    const ok = await run(() => del(`/items/${deleting.id}`), `Deleted ${deleting.name}.`)
    setBusy(false)
    if (ok) setDeleting(null)
  }

  const editing = catalog.items.find(item => item.id === editingId)
  const filtering = term || category !== 'all' || status !== 'all'

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <h1>Menu items</h1>
          <p className="muted">Changes save straight to Supabase. The website picks them up the next time a customer loads the menu.</p>
        </div>
        <button type="button" className="button primary" onClick={() => setAdding(true)}>+ Add item</button>
      </header>

      <div className="filters" role="search">
        <label className="srOnly" htmlFor="item-search">Search items</label>
        <input id="item-search" type="search" placeholder="Search by name or description…" value={search} onChange={event => setSearch(event.target.value)} />
        <label className="srOnly" htmlFor="item-category">Category</label>
        <select id="item-category" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="all">All categories</option>
          {categories.map(slug => <option key={slug} value={slug}>{categoryLabel(slug)}</option>)}
        </select>
        <label className="srOnly" htmlFor="item-status">Status</label>
        <select id="item-status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">Shown and hidden</option>
          <option value="shown">Shown only</option>
          <option value="hidden">Hidden only</option>
        </select>
        <span className="muted resultCount" aria-live="polite">{visible.length} of {catalog.items.length} items</span>
      </div>

      {sections.length === 0 && <p className="emptyMessage">No items match. {filtering && 'Try clearing the search or filters.'}</p>}

      {sections.map(section => (
        <section key={section.slug ?? 'none'} className="panel itemSection">
          <div className="panelHead">
            <h2>{categoryLabel(section.slug)}</h2>
            {section.slug && (isLiveCategory(section.slug)
              ? <Badge tone="good" title="The website reads this category from the database">● Live on website</Badge>
              : <Badge tone="warning" title="The website still shows this category from its built-in menu file">Not live on website</Badge>)}
          </div>
          <table className="itemTable">
            <thead>
              <tr>
                <th scope="col" className="orderCol"><span className="srOnly">Order</span></th>
                <th scope="col">Item</th>
                <th scope="col" className="num">Price</th>
                <th scope="col">Shown on menu</th>
                <th scope="col"><span className="srOnly">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {section.items.map(item => {
                const variant = displayVariant(item)
                const web = websiteStatus(item)
                const siblings = catalog.items.filter(other => other.category === item.category)
                const index = siblings.indexOf(item)
                return (
                  <tr key={item.id} className={item.is_active ? '' : 'isHidden'}>
                    <td className="orderCol">
                      {!filtering && section.slug && (
                        <span className="orderButtons">
                          <button type="button" className="iconButton" onClick={() => move(item, -1)} disabled={index === 0} aria-label={`Move ${item.name} up`}>▲</button>
                          <button type="button" className="iconButton" onClick={() => move(item, 1)} disabled={index === siblings.length - 1} aria-label={`Move ${item.name} down`}>▼</button>
                        </span>
                      )}
                    </td>
                    <td>
                      <button type="button" className="itemName" onClick={() => setEditingId(item.id)}>{item.name}</button>
                      {item.description && <p className="itemDesc">{item.description}</p>}
                      {item.is_active && !web.onWebsite && isLiveCategory(item.category) && <p className="itemWarn">⚠ {web.reason}</p>}
                    </td>
                    <td className="num">
                      {formatCents(variant?.base_price_cents)}
                      {item.variants.length > 1 && <span className="muted small"> +{item.variants.length - 1} size{item.variants.length > 2 ? 's' : ''}</span>}
                    </td>
                    <td>
                      <Toggle checked={item.is_active} label={item.is_active ? 'Shown' : 'Hidden'}
                        onChange={checked => run(() => patch(`/items/${item.id}`, { is_active: checked }), `${item.name} is now ${checked ? 'shown on' : 'hidden from'} the menu.`)} />
                    </td>
                    <td className="rowActions">
                      <button type="button" className="button small" onClick={() => setEditingId(item.id)}>Edit</button>
                      <button type="button" className="button small dangerOutline" onClick={() => setDeleting(item)}>Delete</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      ))}

      {adding && <NewItemModal catalog={catalog} categories={categories} run={run} defaultCategory={category === 'all' ? '' : category}
        onClose={() => setAdding(false)} onCreated={id => { setAdding(false); setEditingId(id) }} />}
      {editing && <ItemEditor item={editing} catalog={catalog} categories={categories} run={run} onClose={() => setEditingId(null)} />}
      {deleting && (
        <ConfirmDialog title={`Delete ${deleting.name}?`} busy={busy} onCancel={() => setDeleting(null)} onConfirm={confirmDelete}
          message={<>This permanently removes <strong>{deleting.name}</strong>, all its sizes and prices, and its add-on settings from Supabase. Shared add-on groups are kept. If you might bring it back, use <strong>Hide</strong> instead.</>} />
      )}
    </div>
  )
}

function NewItemModal({ catalog, categories, run, defaultCategory, onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '', category: defaultCategory, price: '', copyFrom: '', shown: true })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
  const sameCategory = catalog.items.filter(item => item.category === form.category && item.variants.some(v => v.groups.length > 0))

  async function submit(event) {
    event.preventDefault()
    const priceCents = dollarsToCents(form.price)
    if (priceCents === null) return setError('Enter a price like 12.99.')
    if (!form.category) return setError('Choose or type a category.')
    setError(null)
    setBusy(true)
    let createdId = null
    const ok = await run(async () => {
      const result = await post('/items', {
        name: form.name, description: form.description || null, category: form.category,
        price_cents: priceCents, is_active: form.shown, copy_addons_from: form.copyFrom || null,
      })
      createdId = result.id
    }, `Added ${form.name}.`)
    setBusy(false)
    if (ok) onCreated(createdId)
  }

  return (
    <Modal title="Add a menu item" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="new-name">Name</label>
          <input id="new-name" required maxLength={120} value={form.name} onChange={event => set('name', event.target.value)} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="new-desc">Description <span className="muted">(optional)</span></label>
          <textarea id="new-desc" rows={3} maxLength={1000} value={form.description} onChange={event => set('description', event.target.value)} />
        </div>
        <div className="fieldRow">
          <div className="field">
            <label htmlFor="new-category">Category</label>
            <CategoryField id="new-category" value={form.category} categories={categories} onChange={value => { set('category', value); set('copyFrom', '') }} />
          </div>
          <div className="field narrow">
            <label htmlFor="new-price">Price ($)</label>
            <input id="new-price" inputMode="decimal" required placeholder="12.99" value={form.price} onChange={event => set('price', event.target.value)} />
          </div>
        </div>
        {sameCategory.length > 0 && (
          <div className="field">
            <label htmlFor="new-copy">Copy add-ons from <span className="muted">(optional)</span></label>
            <select id="new-copy" value={form.copyFrom} onChange={event => set('copyFrom', event.target.value)}>
              <option value="">Don’t copy. I’ll set add-ons myself</option>
              {sameCategory.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <p className="hint">Gives the new item the same choices (proteins, extras, upgrades) as an existing one.</p>
          </div>
        )}
        <Toggle checked={form.shown} onChange={value => set('shown', value)} label="Show on the menu right away" />
        {form.category && !isLiveCategory(form.category) && (
          <p className="hint warn">Note: the website doesn’t read “{categoryLabel(form.category)}” from the database yet, so this item will be saved but won’t appear on the site.</p>
        )}
        {error && <p className="fieldError" role="alert">{error}</p>}
        <div className="formActions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Adding…' : 'Add item'}</button>
        </div>
      </form>
    </Modal>
  )
}
