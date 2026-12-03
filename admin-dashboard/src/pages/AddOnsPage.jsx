import { useState } from 'react'
import { del, patch, post } from '../lib/api.js'
import { centsToInput, dollarsToCents } from '../lib/money.js'
import { Badge, ConfirmDialog, Modal } from '../components/ui.jsx'

/**
 * Add-on groups ("Burrito protein", "Kids drink", ...) and their choices.
 * A group can be shared by several items, so editing it here changes it everywhere.
 */
export default function AddOnsPage({ catalog, run }) {
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  // Which items offer each group (any size).
  const usedBy = new Map()
  for (const item of catalog.items) {
    for (const variant of item.variants) {
      for (const link of variant.groups) {
        if (!usedBy.has(link.group_id)) usedBy.set(link.group_id, new Set())
        usedBy.get(link.group_id).add(item.name)
      }
    }
  }

  const term = search.trim().toLowerCase()
  const groups = catalog.groups.filter(group => !term || group.name.toLowerCase().includes(term) ||
    group.options.some(option => option.name.toLowerCase().includes(term)))

  async function confirmDelete() {
    setBusy(true)
    const ok = await run(() => del(`/groups/${deleting.id}`), `Deleted ${deleting.name}.`)
    setBusy(false)
    if (ok) setDeleting(null)
  }

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <h1>Add-on groups</h1>
          <p className="muted">Choices customers pick from, like proteins, drinks and extras. A group can be shared by many items, so a change here applies to all of them.</p>
        </div>
        <button type="button" className="button primary" onClick={() => setCreating(true)}>+ New group</button>
      </header>

      <div className="filters" role="search">
        <label className="srOnly" htmlFor="group-search">Search add-ons</label>
        <input id="group-search" type="search" placeholder="Search groups or choices…" value={search} onChange={event => setSearch(event.target.value)} />
        <span className="muted resultCount" aria-live="polite">{groups.length} of {catalog.groups.length} groups</span>
      </div>

      <div className="groupGrid">
        {groups.map(group => (
          <GroupCard key={group.id} group={group} users={[...(usedBy.get(group.id) ?? [])].sort()} run={run} onDelete={() => setDeleting(group)} />
        ))}
      </div>

      {creating && <NewGroupModal run={run} onClose={() => setCreating(false)} />}
      {deleting && (
        <ConfirmDialog title={`Delete ${deleting.name}?`} busy={busy} onCancel={() => setDeleting(null)} onConfirm={confirmDelete}
          message={<>This permanently deletes the group <strong>{deleting.name}</strong> and its {deleting.options.length} choice(s).</>} />
      )}
    </div>
  )
}

function GroupCard({ group, users, run, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ name: group.name, label: group.label })
  const [adding, setAdding] = useState({ name: '', price: '' })
  const [error, setError] = useState(null)

  async function saveGroup(event) {
    event.preventDefault()
    const ok = await run(() => patch(`/groups/${group.id}`, form), 'Saved group.')
    if (ok) setEditing(false)
  }

  async function addOption(event) {
    event.preventDefault()
    const cents = adding.price.trim() === '' ? 0 : dollarsToCents(adding.price)
    if (cents === null) return setError('Enter an extra charge like 1.50, or leave it blank for free.')
    setError(null)
    const ok = await run(() => post(`/groups/${group.id}/options`, { name: adding.name, price_delta_cents: cents }), `Added ${adding.name}.`)
    if (ok) setAdding({ name: '', price: '' })
  }

  return (
    <section className="panel groupCard" aria-labelledby={`group-${group.id}`}>
      {editing ? (
        <form className="form" onSubmit={saveGroup}>
          <div className="field">
            <label htmlFor={`gname-${group.id}`}>Group name <span className="muted">(for you)</span></label>
            <input id={`gname-${group.id}`} required maxLength={80} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor={`glabel-${group.id}`}>Customer prompt <span className="muted">(shown on the website)</span></label>
            <input id={`glabel-${group.id}`} required maxLength={80} value={form.label} onChange={event => setForm({ ...form, label: event.target.value })} />
          </div>
          <div className="formActions">
            <button type="button" className="button" onClick={() => { setEditing(false); setForm({ name: group.name, label: group.label }) }}>Cancel</button>
            <button type="submit" className="button primary">Save</button>
          </div>
        </form>
      ) : (
        <div className="panelHead">
          <div>
            <h3 id={`group-${group.id}`}>{group.name}</h3>
            <p className="panelSub">Customers see: “{group.label}”</p>
          </div>
          <span className="rowActions">
            <button type="button" className="button small" onClick={() => setEditing(true)}>Rename</button>
            <button type="button" className="button small dangerOutline" onClick={onDelete} disabled={users.length > 0}
              title={users.length > 0 ? 'Remove this group from every item before deleting it' : undefined}>Delete</button>
          </span>
        </div>
      )}

      <p className="usedBy">
        {users.length === 0 ? <Badge tone="warning">Not offered on any item</Badge>
          : <>Offered on: {users.join(', ')}</>}
      </p>

      <table className="editTable compact">
        <thead><tr><th scope="col">Choice</th><th scope="col">Extra ($)</th><th scope="col" title="Price to double this choice; blank = can’t be doubled">Double ($)</th><th scope="col" title="Can be ordered as double meat on tacos">Dbl meat</th><th scope="col">Order</th><th scope="col"><span className="srOnly">Actions</span></th></tr></thead>
        <tbody>
          {group.options.map(option => (
            <OptionRow key={`${option.id}-${option.name}-${option.price_delta_cents}-${option.double_portion_price_delta_cents}-${option.sort_order}`} option={option} run={run} />
          ))}
          {group.options.length === 0 && <tr><td colSpan={6} className="muted">No choices yet.</td></tr>}
        </tbody>
      </table>
      <form className="inlineAdd" onSubmit={addOption}>
        <label className="srOnly" htmlFor={`oname-${group.id}`}>New choice name</label>
        <input id={`oname-${group.id}`} placeholder="New choice" required maxLength={80} value={adding.name} onChange={event => setAdding({ ...adding, name: event.target.value })} />
        <label className="srOnly" htmlFor={`oprice-${group.id}`}>Extra charge</label>
        <input id={`oprice-${group.id}`} className="priceInput" inputMode="decimal" placeholder="0.00" value={adding.price} onChange={event => setAdding({ ...adding, price: event.target.value })} />
        <button type="submit" className="button small">+ Add</button>
      </form>
      {error && <p className="fieldError" role="alert">{error}</p>}
    </section>
  )
}

function OptionRow({ option, run }) {
  const [form, setForm] = useState({
    name: option.name,
    price: centsToInput(option.price_delta_cents),
    double: centsToInput(option.double_portion_price_delta_cents),
    sort: String(option.sort_order),
  })
  const price = dollarsToCents(form.price)
  const double = form.double.trim() === '' ? null : dollarsToCents(form.double)
  const sort = Number.parseInt(form.sort, 10)
  const valid = form.name.trim() && price !== null && (form.double.trim() === '' || double !== null) && Number.isInteger(sort)
  const dirty = form.name !== option.name || price !== option.price_delta_cents || double !== option.double_portion_price_delta_cents || sort !== option.sort_order
  const set = key => event => setForm({ ...form, [key]: event.target.value })

  function save() {
    run(() => patch(`/options/${option.id}`, { name: form.name, price_delta_cents: price, double_portion_price_delta_cents: double, sort_order: sort }), `Saved ${form.name}.`)
  }

  return (
    <tr>
      <td><input aria-label="Choice name" value={form.name} maxLength={80} onChange={set('name')} /></td>
      <td><input aria-label={`Extra charge for ${option.name}`} className="priceInput" inputMode="decimal" value={form.price} aria-invalid={price === null} onChange={set('price')} /></td>
      <td><input aria-label={`Double portion price for ${option.name}`} className="priceInput" inputMode="decimal" placeholder="—" value={form.double} onChange={set('double')} /></td>
      <td>
        <input type="checkbox" aria-label={`${option.name} available as double meat`} checked={option.double_meat_available}
          onChange={event => run(() => patch(`/options/${option.id}`, { double_meat_available: event.target.checked }))} />
      </td>
      <td><input aria-label={`Order of ${option.name}`} className="numInput" inputMode="numeric" value={form.sort} onChange={set('sort')} /></td>
      <td className="rowActions">
        {dirty && <button type="button" className="button small primary" disabled={!valid} onClick={save}>Save</button>}
        <button type="button" className="iconButton danger" aria-label={`Delete choice ${option.name}`}
          onClick={() => window.confirm(`Delete the choice “${option.name}”?`) && run(() => del(`/options/${option.id}`), `Deleted ${option.name}.`)}>✕</button>
      </td>
    </tr>
  )
}

function NewGroupModal({ run, onClose }) {
  const [form, setForm] = useState({ name: '', label: 'Choose one' })
  async function submit(event) {
    event.preventDefault()
    if (await run(() => post('/groups', form), `Created ${form.name}. Add its choices below.`)) onClose()
  }
  return (
    <Modal title="New add-on group" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="ng-name">Group name <span className="muted">(for you, e.g. “Salsa choice”)</span></label>
          <input id="ng-name" required maxLength={80} autoFocus value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="ng-label">Customer prompt <span className="muted">(shown on the website)</span></label>
          <input id="ng-label" required maxLength={80} value={form.label} onChange={event => setForm({ ...form, label: event.target.value })} />
        </div>
        <p className="hint">After creating it, add choices here, then offer it on items from each item’s editor.</p>
        <div className="formActions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">Create group</button>
        </div>
      </form>
    </Modal>
  )
}
