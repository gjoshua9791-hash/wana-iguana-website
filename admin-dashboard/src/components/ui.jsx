import { useEffect, useId, useRef } from 'react'

/** A modal built on the native <dialog>: Esc closes it and focus is trapped inside. */
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className={`modal${wide ? ' modalWide' : ''}`} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose() }}>
      <header className="modalHeader">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="iconButton" onClick={onClose} aria-label="Close">✕</button>
      </header>
      <div className="modalBody">{children}</div>
    </dialog>
  )
}

/** "Are you sure?" for destructive actions. */
export function ConfirmDialog({ title, message, confirmLabel = 'Delete', onConfirm, onCancel, busy }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="confirmText">{message}</p>
      <div className="formActions">
        <button type="button" className="button" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="button danger" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </Modal>
  )
}

export function StatTile({ label, value, note }) {
  return (
    <div className="statTile">
      <p className="statLabel">{label}</p>
      <p className="statValue">{value}</p>
      {note && <p className="statNote">{note}</p>}
    </div>
  )
}

export function Badge({ tone = 'neutral', children, title }) {
  return <span className={`badge badge-${tone}`} title={title}>{children}</span>
}

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
      <span className="toggleTrack" aria-hidden="true"><span className="toggleThumb" /></span>
      <span>{label}</span>
    </label>
  )
}

/** Placeholder panel for statistics that need order data (no orders table yet). */
export function AwaitingOrders({ title, description }) {
  return (
    <section className="panel awaiting" aria-label={`${title} (waiting for order data)`}>
      <div className="panelHead">
        <h3>{title}</h3>
        <Badge tone="neutral">Needs order data</Badge>
      </div>
      <p>{description}</p>
    </section>
  )
}
