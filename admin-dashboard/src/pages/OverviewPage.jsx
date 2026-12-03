import BarChart from '../components/BarChart.jsx'
import { AwaitingOrders, Badge, StatTile } from '../components/ui.jsx'
import { formatCents } from '../lib/money.js'
import * as stats from '../lib/stats.js'

const ORDER_PANELS = [
  ['Most ordered items', 'Your top sellers ranked by how many were ordered, for today, this week or this month.'],
  ['Revenue', 'Total sales, with comparisons to the previous period.'],
  ['Average order value', 'How much a typical order is worth, and whether it is going up.'],
  ['Busiest hours and days', 'When orders come in, to help with staffing and prep.'],
  ['Popular add-ons', 'Which proteins, extras and upgrades customers pick most often, and what they add to sales.'],
  ['Slow movers', 'Items that rarely sell, which may be worth changing or removing.'],
]

export default function OverviewPage({ catalog }) {
  const s = stats.summary(catalog)
  const categories = stats.byCategory(catalog)
  const bands = stats.priceBands(catalog)
  const extremes = stats.priceExtremes(catalog)
  const custom = stats.mostCustomizable(catalog)
  const addons = stats.addonPricing(catalog)
  const issues = stats.menuIssues(catalog)
  const serious = issues.filter(issue => issue.level !== 'minor')
  const minor = issues.filter(issue => issue.level === 'minor')

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <h1>Overview</h1>
          <p className="muted">A snapshot of the menu as it is in Supabase right now.</p>
        </div>
      </header>

      <div className="statGrid">
        <StatTile label="Menu items" value={s.totalItems} note={`${s.shownItems} shown · ${s.hiddenItems} hidden`} />
        <StatTile label="On the website now" value={s.onWebsite} note="Shown, priced, and in a category the site reads" />
        <StatTile label="Average price" value={formatCents(s.averagePrice)} note={`Median ${formatCents(s.medianPrice)}`} />
        <StatTile label="Add-on choices" value={s.addonChoices} note={`in ${s.addonGroups} groups · ${addons.paidChoices} cost extra`} />
      </div>

      <section className="panel">
        <div className="panelHead">
          <h3>Menu health</h3>
          {serious.length === 0 ? <Badge tone="good">✓ No problems found</Badge> : <Badge tone="serious">⚠ {serious.length} to fix</Badge>}
        </div>
        {issues.length === 0 && <p className="muted">Everything on the menu looks complete.</p>}
        {serious.length > 0 && (
          <ul className="issueList">
            {serious.map(issue => <li key={issue.text} className={`issue issue-${issue.level}`}><span aria-hidden="true">⚠</span> {issue.text}</li>)}
          </ul>
        )}
        {minor.length > 0 && (
          <details className="minorIssues">
            <summary>{minor.length} small suggestion{minor.length === 1 ? '' : 's'}</summary>
            <ul className="issueList">
              {minor.map(issue => <li key={issue.text} className="issue issue-minor">{issue.text}</li>)}
            </ul>
          </details>
        )}
      </section>

      <div className="chartGrid">
        <BarChart title="Items per category" subtitle="Hover a bar for shown/hidden counts. ‘Not live’ categories aren’t on the website yet."
          columnLabel="Items"
          rows={categories.map(c => ({
            label: c.label, value: c.items, tag: c.live ? null : 'not live',
            detail: `${c.shown} shown, ${c.items - c.shown} hidden`,
          }))} />
        <BarChart title="Average price by category" subtitle="Based on each item’s default price."
          columnLabel="Average" formatValue={formatCents}
          rows={categories.filter(c => c.averagePrice !== null).map(c => ({
            label: c.label, value: c.averagePrice,
            detail: `Range ${formatCents(c.minPrice)} – ${formatCents(c.maxPrice)}`,
          }))} />
        <BarChart title="Price spread" subtitle="How many shown items fall in each price band."
          columnLabel="Items" rows={bands.map(band => ({ label: band.label, value: band.count }))} />
        <BarChart title="Most customizable items" subtitle="Number of add-on choices a customer can pick from."
          columnLabel="Choices" emptyText="No items have add-ons yet."
          rows={custom.map(item => ({ label: item.name, value: item.choices, detail: `${item.groups} add-on group${item.groups === 1 ? '' : 's'}` }))} />
      </div>

      <div className="twoCol">
        <section className="panel">
          <h3>Highest priced</h3>
          <PriceList rows={extremes.priciest} />
        </section>
        <section className="panel">
          <h3>Lowest priced</h3>
          <PriceList rows={extremes.cheapest} />
        </section>
        <section className="panel">
          <h3>Add-on pricing</h3>
          <dl className="factList">
            <div><dt>Paid add-ons</dt><dd>{addons.paidChoices} of {addons.totalChoices}</dd></div>
            <div><dt>Average extra charge</dt><dd>{formatCents(addons.averageUpcharge)}</dd></div>
            <div><dt>Biggest extra charge</dt><dd>{addons.priciest ? `${formatCents(addons.priciest.price)} (${addons.priciest.name})` : '—'}</dd></div>
            <div><dt>Can be doubled</dt><dd>{addons.doublePortionChoices} choices</dd></div>
          </dl>
        </section>
      </div>

      <h2 className="sectionTitle">Sales &amp; orders</h2>
      <p className="muted sectionIntro">
        These fill in automatically once the website takes orders and saves them to the database.
        Right now the website’s cart is not sent anywhere, so there is no order history to analyse.
      </p>
      <div className="awaitingGrid">
        {ORDER_PANELS.map(([title, description]) => <AwaitingOrders key={title} title={title} description={description} />)}
      </div>
    </div>
  )
}

function PriceList({ rows }) {
  return (
    <ol className="priceList">
      {rows.map(row => (
        <li key={row.id}><span>{row.name} <span className="muted">· {row.category}</span></span><strong>{formatCents(row.price)}</strong></li>
      ))}
    </ol>
  )
}
