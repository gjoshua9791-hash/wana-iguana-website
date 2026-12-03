import { useRef, useState } from 'react'
import { menu } from '../data/menu'
import { menuWithCategory } from '../utils/menuExplorer'
import { useMenuCategory } from '../utils/useOriginalTacos'
import { answerMenuQuestion } from './menuAssistant'
import { useCart } from '../cart/CartContext'
import { basePrice } from '../cart/cart'
import './assistant.css'

const STARTER = { id: 0, role: 'assistant', text: 'Hi! Ask me about the menu, such as “What shrimp dishes are under $20?” or “What’s in the Fajita Burrito?”' }
const SUGGESTIONS = ['Popular dishes', 'Shrimp under $20', 'What burritos do you have?']

export default function AssistantPage() {
  const [messages, setMessages] = useState([STARTER])
  const [draft, setDraft] = useState('')
  const [pendingContext, setPendingContext] = useState(null)
  const nextId = useRef(1)
  const { openItem } = useCart()
  const tacos = useMenuCategory('original-tacos')
  const burritos = useMenuCategory('burritos')
  const favorites = useMenuCategory('favorites')
  const kidsMenu = useMenuCategory('kids-menu')
  const loading = [tacos, burritos, favorites, kidsMenu].some(source => source.status === 'loading')
  const unavailable = [tacos, burritos, favorites, kidsMenu].some(source => source.status === 'error')
  const sections = menuWithCategory(
    menuWithCategory(
      menuWithCategory(menuWithCategory(menu, tacos, 'Original Tacos'), burritos, 'Burritos'),
      favorites, 'Favorites',
    ), kidsMenu, 'Kids Menu',
  ).filter(section => section.items.length)

  function orderableItem(result) {
    const section = sections.find(entry => entry.category === result.category)
    const item = section?.items.find(entry => result.id ? entry.id === result.id : entry.name === result.name)
    const price = item && basePrice(item)
    return Number.isSafeInteger(price) && price >= 0 ? item : null
  }

  function ask(value) {
    const question = value.trim()
    if (!question || loading) return
    const answer = answerMenuQuestion(question, sections, pendingContext)
    setPendingContext(answer.nextContext ?? null)
    setMessages(current => [...current,
      { id: nextId.current++, role: 'user', text: question },
      { id: nextId.current++, role: 'assistant', ...answer },
    ])
    setDraft('')
  }

  return <section className="assistantPage" aria-labelledby="assistant-title">
    <div className="assistantIntro">
      <p className="eyebrow">Find something delicious</p>
      <h1 id="assistant-title">Menu assistant</h1>
      <p>Ask about dishes, ingredients mentioned in descriptions, categories, and base prices. This guide uses our menu data and may not know current availability.</p>
    </div>
    <div className="assistantChat">
      <div className="assistantChatHeader">
        <div><strong>Wana Iguana menu guide</strong><span>Answers from the available menu</span></div>
        <button type="button" onClick={() => { setMessages([STARTER]); setPendingContext(null) }} disabled={messages.length === 1}>New chat</button>
      </div>
      {loading && <p className="assistantNotice" role="status">Loading menu items…</p>}
      {unavailable && !loading && <p className="assistantNotice" role="status">Some live menu categories could not load. You can still ask about the available menu; visit Menu to retry those categories.</p>}
      <div className="assistantMessages" role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions text">
        {messages.map(message => <div key={message.id} className={`assistantMessage ${message.role}`}>
          <span className="assistantMessageLabel">{message.role === 'user' ? 'You' : 'Menu guide'}</span>
          <p>{message.text}</p>
          {message.items?.length > 0 && <ol className={`assistantResults ${message.mode === 'choose' ? 'choices' : ''}`}>
            {message.items.map(item => <li key={`${item.category}-${item.name}`}>
              {message.mode === 'choose'
                ? <button type="button" onClick={() => ask(item.name)}>{item.name}</button>
                : <a href={item.href}>{item.name}</a>}
              <span>{item.category}{item.price ? ` · ${item.price}` : ''}</span>
              {message.mode !== 'choose' && item.description && <small>{item.description}</small>}
              {message.mode === 'detail' && item.choices?.length > 0 && <div className="assistantChoiceGroups">
                <strong>Available choices</strong>
                <ul>{item.choices.map(group => <li key={group.label}>{group.label}: {group.options.join(', ')}</li>)}</ul>
              </div>}
              {orderableItem(item) && <button className="assistantAddButton" type="button"
                onClick={() => openItem(orderableItem(item))}>Add to cart</button>}
            </li>)}
          </ol>}
        </div>)}
      </div>
      {messages.length === 1 && <div className="assistantSuggestions" aria-label="Example questions">
        {SUGGESTIONS.map(question => <button key={question} type="button" disabled={loading} onClick={() => ask(question)}>{question}</button>)}
      </div>}
      <form className="assistantComposer" onSubmit={event => { event.preventDefault(); ask(draft) }}>
        <label htmlFor="assistant-question">Your menu question</label>
        <div><input id="assistant-question" value={draft} maxLength={250} onChange={event => setDraft(event.target.value)} placeholder="Try “chicken dishes under $15”" />
          <button type="submit" disabled={loading || !draft.trim()}>Ask</button></div>
      </form>
      <p className="assistantDisclaimer">For allergies or dietary needs, confirm ingredients and preparation with the restaurant before ordering.</p>
    </div>
  </section>
}
