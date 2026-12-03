import { useState } from 'react'

/**
 * Single-series horizontal bar chart in plain HTML/CSS.
 * - One color (the series), so no legend: the title names the measure.
 * - Value printed at each bar's tip in text color; bars round only at the data end.
 * - Hover or keyboard focus on a row shows a tooltip with the detail line.
 * - "Table" switches to an accessible table of the same numbers.
 */
export default function BarChart({ title, subtitle, rows, formatValue = String, columnLabel = 'Value', emptyText = 'Nothing to show yet.' }) {
  const [asTable, setAsTable] = useState(false)
  const [active, setActive] = useState(null)
  const max = Math.max(0, ...rows.map(row => row.value))

  return (
    <section className="panel chart">
      <div className="panelHead">
        <div>
          <h3>{title}</h3>
          {subtitle && <p className="panelSub">{subtitle}</p>}
        </div>
        {rows.length > 0 && (
          <button type="button" className="linkButton" onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
            {asTable ? 'Show chart' : 'Show table'}
          </button>
        )}
      </div>

      {rows.length === 0 ? <p className="muted">{emptyText}</p> : asTable ? (
        <table className="dataTable">
          <thead><tr><th scope="col">Name</th><th scope="col" className="num">{columnLabel}</th><th scope="col">Detail</th></tr></thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.label}><th scope="row">{row.label}</th><td className="num">{formatValue(row.value)}</td><td>{row.detail ?? ''}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="bars" onMouseLeave={() => setActive(null)}>
          {rows.map(row => {
            const pct = max > 0 ? (row.value / max) * 100 : 0
            const isActive = active === row.label
            return (
              <li key={row.label} className={`barRow${isActive ? ' isActive' : ''}`} tabIndex={0}
                aria-label={`${row.label}: ${formatValue(row.value)}${row.detail ? `. ${row.detail}` : ''}`}
                onMouseEnter={() => setActive(row.label)} onFocus={() => setActive(row.label)} onBlur={() => setActive(null)}>
                <span className="barLabel">{row.label}{row.tag && <span className="barTag">{row.tag}</span>}</span>
                <span className="barTrack">
                  <span className="bar" style={{ width: `${Math.max(pct, row.value > 0 ? 1.5 : 0)}%` }} />
                  <span className="barValue">{formatValue(row.value)}</span>
                </span>
                {isActive && row.detail && <span className="tooltip" role="tooltip">{row.detail}</span>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
