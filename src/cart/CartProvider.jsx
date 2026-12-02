import { readCart, saveCart } from './cartStorage'
import { useEffect, useState } from 'react'
import { CartContext } from './CartContext'
import { addLine, configureItem } from './cart'
import CartDialog from './CartDialog'
import './cart.css'

export default function CartProvider({ children }) {
  const [lines, setLines] = useState(() => {
    try { return readCart(window.sessionStorage) } catch { return [] }
  })
  useEffect(() => {
    try { saveCart(window.sessionStorage, lines) } catch { /* Storage may be unavailable. */ }
  }, [lines])
  const [pending, setPending] = useState(null)
  function openItem(item, initial = {}, onAdded) {
    if (!(item.apiItem?.modifierGroups?.length)) {
      const added = configureItem(item)
      add(added)
      onAdded?.()
      setPending({ item, initial, added })
    } else setPending({ item, initial, onAdded })
  }
  function add(item) { setLines(current => addLine(current, item)) }
  function setQuantity(key, quantity) {
    if (Number.isInteger(quantity) && quantity > 0) {
      setLines(current => current.map(line => line.key === key ? { ...line, quantity } : line))
    }
  }
  function remove(key) { setLines(current => current.filter(line => line.key !== key)) }
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  return <CartContext.Provider value={{ lines, count, openItem, setQuantity, remove }}>
    {children}
    {pending && <CartDialog item={pending.item} initial={pending.initial} initialAdded={pending.added} onAdd={line => { add(line); pending.onAdded?.() }} onClose={() => setPending(null)} />}
  </CartContext.Provider>
}
