import AddToOrder from '../cart/AddToOrder'
import { useId, useState } from 'react'
import './MenuItemCard.css'
import { formatCents } from '../utils/formatPrice'
import { configuredMenuPriceCents, doubleCharge } from '../utils/configurePrice'

/** API-backed item with every modifier group in API order. */
export default function MenuItemCard({ item }) {
  const api = item.apiItem
  const groups = (api?.modifierGroups ?? []).filter(group => group.options?.length)
  const [expanded, setExpanded] = useState(false)
  const [selections, setSelections] = useState({})
  const [doubles, setDoubles] = useState({})
  const reactId = useId()
  const panelId = `opts-${reactId}`

  function closeOptionsAfterAdd() {
    setExpanded(false)
    setSelections({})
    setDoubles({})
  }

  function choose(group, optionId, checked) {
    const previous = selections[group.id] ?? []
    const next = optionId == null ? [] : group.maxSelect === 1 ? [optionId] : checked
      ? [...previous, optionId] : previous.filter(id => id !== optionId)
    setSelections(current => ({ ...current, [group.id]: next }))
    // Changing a choice always clears its prior second-portion selection.
    setDoubles(current => ({ ...current, [group.id]: false }))
  }

  const baseCents = api?.basePriceCents
  const configuredCents = configuredMenuPriceCents(api, selections, doubles)
  const baseLabel = formatCents(baseCents)
  const configuredLabel = formatCents(configuredCents)
  const priceChanged = configuredCents != null && configuredCents !== baseCents

  return (
    <article className={`menuRow ${item.image ? 'withImage' : 'withoutImage'}`}>
      {item.image && <img src={item.image} alt="" className="menuRowImage" loading="lazy" />}
      <div className="menuRowContent">
        <div className="menuRowTop">
          <h4>{api?.name ?? item.name}</h4>
          <div className="menuRowMeta">
            {item.popular && <span className="popularTag">Popular</span>}
            {baseLabel && (priceChanged
              ? <span className="price priceWithOptions">
                  <span className="priceBase">Base {baseLabel}</span>
                  <span className="priceConfigured">With options {configuredLabel}</span>
                </span>
              : <span className="price">{baseLabel}</span>)}
          </div>
        </div>
        {(api?.description ?? item.description) && <p>{api?.description ?? item.description}</p>}
        {groups.length > 0 && <div className="itemOptions">
          <button type="button" className="chooseOptionsBtn" aria-expanded={expanded}
            aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
            Choose options
            <span className="chooseOptionsCaret" aria-hidden="true">{expanded ? '▲' : '▼'}</span>
          </button>
          {expanded && <div id={panelId} className="itemOptionsPanel">
            {groups.map(group => {
              const ids = selections[group.id] ?? []
              const charge = ids.length === 1 ? doubleCharge(group, ids[0]) : null
              return <fieldset className="proteinGroup" key={group.id}>
                <legend>{group.label} {group.minSelect > 0 ? '(required)' : '(optional)'}</legend>
                <div className="proteinOptionList">
                  {group.minSelect === 0 && group.maxSelect === 1 && <label className="proteinOption">
                    <input type="radio" name={`option-${reactId}-${group.id}`} checked={ids.length === 0}
                      onChange={() => choose(group, null, false)} />
                    <span>None</span>
                  </label>}
                  {group.options.map(option => <label key={option.id} className="proteinOption">
                    <input type={group.maxSelect === 1 ? 'radio' : 'checkbox'}
                      name={`option-${reactId}-${group.id}`} value={option.id}
                      checked={ids.includes(option.id)}
                      onChange={event => choose(group, option.id, event.target.checked)} />
                    <span>{option.name}</span>
                    {option.priceDeltaCents !== 0 && <span className="optionDelta">
                      {option.priceDeltaCents > 0 ? '+' : ''}{formatCents(option.priceDeltaCents)}
                    </span>}
                  </label>)}
                </div>
                {charge && <label className="doubleMeat">
                  <input type="checkbox" checked={Boolean(doubles[group.id])}
                    onChange={event => setDoubles(current => ({ ...current, [group.id]: event.target.checked }))} />
                  <span>{charge.label}</span>
                  <span className="optionDelta">+{formatCents(charge.priceDeltaCents)}</span>
                </label>}
              </fieldset>
            })}
          </div>}
        </div>}
        <AddToOrder item={item} initial={{ selections, doubles }} onAdded={closeOptionsAfterAdd} />
      </div>
    </article>
  )
}
