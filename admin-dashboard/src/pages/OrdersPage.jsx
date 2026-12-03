import { StatTile } from '../components/ui.jsx'

/**
 * Placeholder. The database has no orders table and the website's cart is not
 * submitted anywhere, so there is nothing to show yet. When an orders table is
 * added (a database change, to be approved separately), this page lists them.
 */
export default function OrdersPage() {
  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <h1>Orders</h1>
          <p className="muted">Incoming and past orders will appear here.</p>
        </div>
      </header>

      <div className="statGrid placeholderTiles" aria-hidden="true">
        <StatTile label="Orders today" value="—" />
        <StatTile label="Sales today" value="—" />
        <StatTile label="Average order" value="—" />
        <StatTile label="Most ordered" value="—" />
      </div>

      <section className="panel emptyState">
        <span className="emptyIcon" aria-hidden="true">🧾</span>
        <h2>No order data yet</h2>
        <p>
          The website’s cart stays on the customer’s device and is not sent to the restaurant,
          so there are no orders to show. Once online ordering is added and orders are saved
          to the database, this page will list them, and the Overview page will show top sellers,
          revenue, busiest hours and popular add-ons.
        </p>
        <table className="dataTable ghostTable">
          <caption className="srOnly">Example of the columns this page will show</caption>
          <thead><tr><th scope="col">Order</th><th scope="col">Time</th><th scope="col">Items</th><th scope="col" className="num">Total</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {[1, 2, 3].map(row => (
              <tr key={row}><td><span className="ghost" /></td><td><span className="ghost" /></td><td><span className="ghost wide" /></td><td className="num"><span className="ghost" /></td><td><span className="ghost" /></td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
