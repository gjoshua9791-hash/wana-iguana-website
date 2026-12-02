import { useCart } from './CartContext'
import { cartSubtotal } from './cart'
import { formatCents } from '../utils/formatPrice'

export default function CartPage() {
  const { lines, count, setQuantity, remove } = useCart()
  return <section className="cartPage" aria-labelledby="cart-title">
    <p className="eyebrow">Your next favorites</p>
    <h1 id="cart-title">Your shopping cart</h1>
    <p role="status">{count} {count === 1 ? 'item' : 'items'} in your cart</p>
    <p className="cartHint">Your cart is saved in this browser tab when browser storage is available. It is not linked to an account.</p>
    {lines.length === 0 ? <div className="cartEmpty"><h2>Your cart is empty</h2><p>Explore the menu and add something you love.</p>
      <a className="orderButton" href="#/menu">Explore the menu</a></div> : <>
      <div className="cartLines">{lines.map(line => <article className="cartLine" key={line.key}>
        <div><h2>{line.name}</h2>{line.options.map((option, index) => <p key={index}>{option}</p>)}
          {line.note && <p className="cartHint">{line.note}</p>}<p>{formatCents(line.unitCents)} each</p></div>
        <div className="quantityControls" role="group" aria-label={`Quantity for ${line.name}`}>
          <button type="button" disabled={line.quantity <= 1} aria-label={`Decrease ${line.name} quantity`} onClick={() => setQuantity(line.key, line.quantity - 1)}>−</button>
          <span aria-label={`Quantity ${line.quantity}`}>{line.quantity}</span>
          <button type="button" aria-label={`Increase ${line.name} quantity`} onClick={() => setQuantity(line.key, line.quantity + 1)}>+</button>
        </div>
        <strong>{formatCents(line.unitCents * line.quantity)}</strong>
        <button type="button" className="cartSecondary" aria-label={`Remove ${line.name}`} onClick={() => remove(line.key)}>Remove</button>
      </article>)}</div>
      <div className="cartSummary"><h2>Estimated subtotal <span>{formatCents(cartSubtotal(lines))}</span></h2>
        <p>Before tax and any fees. Final prices and availability must be confirmed before ordering.</p>
        <p>Online checkout is coming soon. Nothing in this cart has been sent to the restaurant.</p>
        <a href="#/menu" className="cartSecondary">Continue shopping</a>
      </div>
    </>}
  </section>
}
