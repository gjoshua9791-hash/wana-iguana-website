import { useState } from 'react'
import { del, patch, post, put } from '../lib/api.js'
import { centsToInput, dollarsToCents, formatCents } from '../lib/money.js'
import { websiteStatus } from '../lib/website.js'
import { Badge, Modal, Toggle } from '../components/ui.jsx'
import CategoryField from '../components/CategoryField.jsx'

/** Edit everything about one menu item. Each section saves on its own. */
export default function ItemEditor({ item, catalog, categories, run, onClose }) {
  const web = websiteStatus(item)
  return (
    <Modal title={`Edit ${item.name}`} onClose={onClose} wide>
      <p className={`webStatus ${web.onWebsite ? 'good' : 'warn'}`} role="status">
        {web.onWebsite ? '● Showing on the website' : `○ Not on the website: ${web.reason}.`}
      </p>
      <DetailsSection key={`d-${item.id}`} item={item} categories={categories} run={run} />
      <SizesSection item={item} run={run} />
      <AddOnsSection item={item} groups={catalog.groups} run={run} />
    </Modal>
  )
}

function DetailsSection({ item, categories, run }) {
  const initial = { name: item.name, description: item.description ?? '', category: item.category ?? '' }
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const dirty = form.name !== initial.name || form.description !== initial.description || form.category !== initial.category

  async function save(event) {
    event.preventDefault()
    const changes = {}
    if (form.name !== initial.name) changes.name = form.name
    if (form.description !== initial.description) changes.description = form.description || null
    if (form.category !== initial.category) changes.category = form.category
    setBusy(true)
    await run(() => patch(`/items/${item.id}`, changes), 'Saved item details.')
    setBusy(false)
  }

  return (
    <section className="editorSection">
      <h3>Details</h3>
      <form className="form" onSubmit={save}>
        <div className="fieldRow">
          <div className="field">
            <label htmlFor="edit-name">Name</label>
            <input id="edit-name" required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="edit-category">Category</label>
            <CategoryField id="edit-category" value={form.category} categories={categories} onChange={value => setForm({ ...form, category: value })} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="edit-desc">Description</label>
          <textarea id="edit-desc" rows={3} maxLength={1000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} />
        </div>
        <div className="formActions spread">
          <Toggle checked={item.is_active} label={item.is_active ? 'Shown on the menu' : 'Hidden from the menu'}
            onChange={checked => run(() => patch(`/items/${item.id}`, { is_active: checked }), checked ? 'Item is now shown.' : 'Item is now hidden.')} />
          <span>
            {dirty && <button type="button" className="button" onClick={() => setForm(initial)}>Undo</button>}
            <button type="submit" className="button primary" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save details'}</button>
          </span>
        </div>
      </form>
    </section>
  )
}

function SizesSection({ item, run }) {
  const [adding, setAdding] = useState({ name: '', price: '' })
  const [error, setError] = useState(null)

  async function add(event) {
    event.preventDefault()
    const cents = dollarsToCents(adding.price)
    if (cents === null) return setError('Enter a price like 12.99.')
    setError(null)
    const ok = await run(() => post(`/items/${item.id}/variants`, { name: adding.name, base_price_cents: cents }), `Added size “${adding.name}”.`)
    if (ok) setAdding({ name: '', price: '' })
  }

  return (
    <section className="editorSection">
      <h3>Sizes &amp; prices</h3>
      <p className="hint">The <strong>default</strong> size’s price is the one the website shows. Most items have just one size (“Base”).</p>
      <table className="editTable">
        <thead><tr><th scope="col">Size name</th><th scope="col">Price ($)</th><th scope="col">Available</th><th scope="col">Default</th><th scope="col"><span className="srOnly">Actions</span></th></tr></thead>
        <tbody>
          {item.variants.map(variant => <SizeRow key={`${variant.id}-${variant.name}-${variant.base_price_cents}`} variant={variant} run={run} onlyOne={item.variants.length === 1} />)}
        </tbody>
      </table>
      <form className="inlineAdd" onSubmit={add}>
        <label className="srOnly" htmlFor="size-name">New size name</label>
        <input id="size-name" placeholder="New size, e.g. Large" required maxLength={60} value={adding.name} onChange={event => setAdding({ ...adding, name: event.target.value })} />
        <label className="srOnly" htmlFor="size-price">New size price</label>
        <input id="size-price" className="priceInput" inputMode="decimal" placeholder="0.00" required value={adding.price} onChange={event => setAdding({ ...adding, price: event.target.value })} />
        <button type="submit" className="button">+ Add size</button>
      </form>
      {error && <p className="fieldError" role="alert">{error}</p>}
    </section>
  )
}

function SizeRow({ variant, run, onlyOne }) {
  const [name, setName] = useState(variant.name)
  const [price, setPrice] = useState(centsToInput(variant.base_price_cents))
  const cents = dollarsToCents(price)
  const dirty = name !== variant.name || cents !== variant.base_price_cents

  function save() {
    if (cents === null) return
    const changes = {}
    if (name !== variant.name) changes.name = name
    if (cents !== variant.base_price_cents) changes.base_price_cents = cents
    run(() => patch(`/variants/${variant.id}`, changes), `Saved ${name}: ${formatCents(cents)}.`)
  }

  return (
    <tr>
      <td><input aria-label="Size name" value={name} maxLength={60} onChange={event => setName(event.target.value)} /></td>
      <td>
        <input aria-label={`Price for ${variant.name}`} className="priceInput" inputMode="decimal" value={price}
          aria-invalid={cents === null} onChange={event => setPrice(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && dirty) save() }} />
      </td>
      <td>
        <Toggle checked={variant.is_active} label={variant.is_active ? 'Yes' : 'No'}
          disabled={variant.is_default && variant.is_active}
          onChange={checked => run(() => patch(`/variants/${variant.id}`, { is_active: checked }))} />
      </td>
      <td>
        {variant.is_default
          ? <Badge tone="good">Default</Badge>
          : <button type="button" className="button small" onClick={() => run(() => post(`/variants/${variant.id}/make-default`), `${variant.name} is now the default size.`)}>Make default</button>}
      </td>
      <td className="rowActions">
        {dirty && <button type="button" className="button small primary" onClick={save} disabled={cents === null}>Save</button>}
        {!variant.is_default && !onlyOne && (
          <button type="button" className="button small dangerOutline" aria-label={`Delete size ${variant.name}`}
            onClick={() => window.confirm(`Delete the size “${variant.name}”?`) && run(() => del(`/variants/${variant.id}`), `Deleted size ${variant.name}.`)}>Delete</button>
        )}
      </td>
    </tr>
  )
}

function AddOnsSection({ item, groups, run }) {
  const defaultVariant = item.variants.find(variant => variant.is_default) ?? item.variants[0]
  const [variantId, setVariantId] = useState(defaultVariant?.id)
  const variant = item.variants.find(entry => entry.id === variantId) ?? defaultVariant
  const [newGroup, setNewGroup] = useState('')
  if (!variant) return null

  const groupById = new Map(groups.map(group => [group.id, group]))
  const linked = new Set(variant.groups.map(link => link.group_id))
  const available = groups.filter(group => !linked.has(group.id))

  async function add(event) {
    event.preventDefault()
    const sort = Math.max(0, ...variant.groups.map(link => link.sort_order)) + 1
    const ok = await run(() => put(`/variants/${variant.id}/groups/${newGroup}`, { min_select: 0, max_select: 1, sort_order: sort }),
      `Added “${groupById.get(newGroup)?.name}” to ${item.name}.`)
    if (ok) setNewGroup('')
  }

  return (
    <section className="editorSection">
      <h3>Add-ons &amp; choices</h3>
      <p className="hint">The choice groups customers see for this item. Edit the choices themselves on the <a href="#/addons">Add-on groups</a> page.</p>
      {item.variants.length > 1 && (
        <div className="field inline">
          <label htmlFor="addon-variant">For size</label>
          <select id="addon-variant" value={variant.id} onChange={event => setVariantId(event.target.value)}>
            {item.variants.map(entry => <option key={entry.id} value={entry.id}>{entry.name}{entry.is_default ? ' (default)' : ''}</option>)}
          </select>
        </div>
      )}
      {variant.groups.length === 0 ? <p className="muted">No add-ons on this size.</p> : (
        <table className="editTable">
          <thead><tr><th scope="col">Group</th><th scope="col">Min picks</th><th scope="col">Max picks</th><th scope="col">Order</th><th scope="col" title="Extra charge for double meat on this item; leave blank if not offered">Double meat ($)</th><th scope="col"><span className="srOnly">Actions</span></th></tr></thead>
          <tbody>
            {variant.groups.map(link => (
              <LinkRow key={`${variant.id}-${link.group_id}-${link.min_select}-${link.max_select}-${link.sort_order}-${link.double_meat_price_delta_cents}`}
                link={link} group={groupById.get(link.group_id)} variantId={variant.id} run={run} />
            ))}
          </tbody>
        </table>
      )}
      {available.length > 0 && (
        <form className="inlineAdd" onSubmit={add}>
          <label className="srOnly" htmlFor="addon-group">Add-on group to add</label>
          <select id="addon-group" value={newGroup} required onChange={event => setNewGroup(event.target.value)}>
            <option value="">Add an add-on group…</option>
            {available.map(group => <option key={group.id} value={group.id}>{group.name} ({group.options.length} choices)</option>)}
          </select>
          <button type="submit" className="button" disabled={!newGroup}>+ Add</button>
        </form>
      )}
    </section>
  )
}

function LinkRow({ link, group, variantId, run }) {
  const [form, setForm] = useState({
    min: String(link.min_select), max: String(link.max_select), sort: String(link.sort_order),
    doubleMeat: centsToInput(link.double_meat_price_delta_cents),
  })
  const min = Number.parseInt(form.min, 10)
  const max = Number.parseInt(form.max, 10)
  const sort = Number.parseInt(form.sort, 10)
  const doubleMeat = form.doubleMeat.trim() === '' ? null : dollarsToCents(form.doubleMeat)
  const valid = Number.isInteger(min) && min >= 0 && Number.isInteger(max) && max >= 1 && max >= min && Number.isInteger(sort) && (form.doubleMeat.trim() === '' || doubleMeat !== null)
  const dirty = min !== link.min_select || max !== link.max_select || sort !== link.sort_order || doubleMeat !== link.double_meat_price_delta_cents
  const set = key => event => setForm({ ...form, [key]: event.target.value })
  const name = group?.name ?? link.group_id

  return (
    <tr>
      <th scope="row">
        {name}
        <span className="muted small"> · {group?.label} · {group?.options.length ?? 0} choices</span>
        {link.min_select > 0 && <Badge tone="neutral">Required</Badge>}
      </th>
      <td><input aria-label={`Minimum picks for ${name}`} className="numInput" inputMode="numeric" value={form.min} onChange={set('min')} /></td>
      <td><input aria-label={`Maximum picks for ${name}`} className="numInput" inputMode="numeric" value={form.max} onChange={set('max')} /></td>
      <td><input aria-label={`Order of ${name}`} className="numInput" inputMode="numeric" value={form.sort} onChange={set('sort')} /></td>
      <td><input aria-label={`Double meat price for ${name}`} className="priceInput" inputMode="decimal" placeholder="—" value={form.doubleMeat} onChange={set('doubleMeat')} /></td>
      <td className="rowActions">
        {dirty && <button type="button" className="button small primary" disabled={!valid}
          onClick={() => run(() => put(`/variants/${variantId}/groups/${link.group_id}`, { min_select: min, max_select: max, sort_order: sort, double_meat_price_delta_cents: doubleMeat }), `Saved ${name}.`)}>Save</button>}
        <button type="button" className="button small dangerOutline" aria-label={`Remove ${name} from this item`}
          onClick={() => run(() => del(`/variants/${variantId}/groups/${link.group_id}`), `Removed ${name} from this item.`)}>Remove</button>
      </td>
    </tr>
  )
}
