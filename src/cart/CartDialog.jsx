import { useEffect, useRef, useState } from 'react'
import { basePrice, configureItem } from './cart'
import { configuredMenuPriceCents, doubleCharge } from '../utils/configurePrice'
import { formatCents } from '../utils/formatPrice'

export default function CartDialog({ item, initial, initialAdded, onAdd, onClose }) {
  const dialog = useRef(null)
  const heading = useRef(null)
  const [selections, setSelections] = useState(initial.selections ?? {})
  const [doubles, setDoubles] = useState(initial.doubles ?? {})
  const [added, setAdded] = useState(initialAdded ?? null)
  const [error, setError] = useState('')
  const groups = (item.apiItem?.modifierGroups ?? []).filter(group => group.options?.length)
  useEffect(() => {
    const node = dialog.current
    const trigger = document.activeElement
    node.showModal()
    return () => { node.close(); if (trigger?.isConnected) trigger.focus() }
  }, [])
  useEffect(() => { if (added) heading.current?.focus() }, [added])

  function choose(group, id, checked) {
    const next = id == null ? [] : group.maxSelect === 1 ? [id] : checked
      ? [...(selections[group.id] ?? []), id]
      : (selections[group.id] ?? []).filter(value => value !== id)
    setSelections(current => ({ ...current, [group.id]: next }))
    setDoubles(current => ({ ...current, [group.id]: false }))
    setError('')
  }
  const preview = item.apiItem
    ? configuredMenuPriceCents(item.apiItem, selections, doubles)
    : basePrice(item)
  function apply(event) {
    event.preventDefault()
    try {
      const line = configureItem(item, selections, doubles)
      onAdd(line)
      setAdded(line)
    } catch (err) { setError(err.message) }
  }
  function viewCart() { onClose(); window.location.hash = '#/cart' }
  return <dialog ref={dialog} className="cartDialog" aria-labelledby="cart-dialog-title" onCancel={onClose}>
    <button type="button" className="dialogClose" aria-label="Close" onClick={onClose}>×</button>
    {added ? <div className="addedPanel">
      <p className="eyebrow">One more favorite</p>
      <h2 id="cart-dialog-title" ref={heading} tabIndex={-1}>Added to your cart</h2>
      <p><strong>{added.name}</strong></p>
      {added.options.map((option, index) => <p key={index}>{option}</p>)}
      <p>{formatCents(added.unitCents)}</p>
      <div className="cartActions">
        <button type="button" className="orderButton" onClick={viewCart}>View cart</button>
        <button type="button" className="cartSecondary" onClick={onClose}>Continue shopping</button>
      </div>
    </div> : <form onSubmit={apply}>
      <p className="eyebrow">Make it yours</p>
      <h2 id="cart-dialog-title">{item.name}</h2>
      <p>{item.apiItem?.description ?? item.description}</p>
      {groups.length === 0 && <p>No selectable options are available for this item. Add the listed version to your cart.</p>}
      {groups.map(group => {
        const ids = selections[group.id] ?? []
        const charge = ids.length === 1 ? doubleCharge(group, ids[0]) : null
        return <fieldset className="cartOptions" key={group.id}>
          <legend>{group.label} {group.minSelect > 0 ? '(required)' : '(optional)'}</legend>
          <p className="cartHint">Choose {group.minSelect === group.maxSelect ? group.minSelect : `${group.minSelect}–${group.maxSelect}`}.</p>
          {group.minSelect === 0 && group.maxSelect === 1 && <label>
            <input type="radio" name={group.id} checked={ids.length === 0}
              onChange={() => choose(group, null, false)} />
            <span>None</span>
          </label>}
          {group.options.map(option => <label key={option.id}>
            <input type={group.maxSelect === 1 ? 'radio' : 'checkbox'} name={group.id} checked={ids.includes(option.id)}
              onChange={event => choose(group, option.id, event.target.checked)} />
            <span>{option.name}</span>
            {option.priceDeltaCents !== 0 && <span>{option.priceDeltaCents > 0 ? '+' : ''}{formatCents(option.priceDeltaCents)}</span>}
          </label>)}
          {charge && <label><input type="checkbox" checked={Boolean(doubles[group.id])}
            onChange={event => setDoubles(current => ({ ...current, [group.id]: event.target.checked }))} />
            <span>{charge.label}</span><span>+{formatCents(charge.priceDeltaCents)}</span></label>}
        </fieldset>
      })}
      {item.cartNote && <p>{item.cartNote}</p>}
      <p className="cartPrice">Item total: {formatCents(preview)}</p>
      {error && <p className="cartError" role="alert">{error}</p>}
      <div className="cartActions"><button type="submit" className="orderButton">Apply & add to cart</button>
        <button type="button" className="cartSecondary" onClick={onClose}>Cancel</button></div>
    </form>}
  </dialog>
}
