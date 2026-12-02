import { useCart } from './CartContext'
import { basePrice } from './cart'

export default function AddToOrder({ item, initial, onAdded }) {
  const { openItem } = useCart()
  const price = basePrice(item)
  const validPrice = Number.isSafeInteger(price) && price >= 0
  return <button type="button" className="orderButton" disabled={!validPrice}
    aria-label={`Add ${item.name} to order`} onClick={() => openItem(item, initial, onAdded)}>
    {validPrice ? 'Add to order' : 'Price unavailable'}
  </button>
}
