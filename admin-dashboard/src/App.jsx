import { useCallback, useEffect, useRef, useState } from 'react'
import { get, post, SIGNED_OUT_EVENT } from './lib/api.js'
import LoginPage from './pages/LoginPage.jsx'
import OverviewPage from './pages/OverviewPage.jsx'
import MenuPage from './pages/MenuPage.jsx'
import AddOnsPage from './pages/AddOnsPage.jsx'
import OrdersPage from './pages/OrdersPage.jsx'

const PAGES = [
  { id: 'overview', label: 'Overview', icon: '◧' },
  { id: 'menu', label: 'Menu items', icon: '☰' },
  { id: 'addons', label: 'Add-on groups', icon: '⊕' },
  { id: 'orders', label: 'Orders', icon: '🧾' },
]

const pageFromHash = () => {
  const id = window.location.hash.replace(/^#\/?/, '')
  return PAGES.some(page => page.id === id) ? id : 'overview'
}

export default function App() {
  const [signedIn, setSignedIn] = useState(null) // null = still checking
  const [page, setPage] = useState(pageFromHash)
  const [catalog, setCatalog] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [toast, setToast] = useState(null)
  const toastRef = useRef(null)

  const reload = useCallback(async () => {
    try {
      setCatalog(await get('/catalog'))
      setLoadError(null)
    } catch (err) {
      setLoadError(err.message)
    }
  }, [])

  const handleSignedIn = useCallback(() => {
    setSignedIn(true)
    reload()
  }, [reload])

  useEffect(() => {
    get('/auth/me')
      .then(data => (data.signedIn ? handleSignedIn() : setSignedIn(false)))
      .catch(() => setSignedIn(false))
    const onSignedOut = () => setSignedIn(false)
    const onHash = () => setPage(pageFromHash())
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut)
    window.addEventListener('hashchange', onHash)
    return () => {
      window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut)
      window.removeEventListener('hashchange', onHash)
    }
  }, [handleSignedIn])

  useEffect(() => {
    if (!toast) return undefined
    // A popover sits in the top layer, above any open editor dialog.
    toastRef.current?.showPopover?.()
    const timer = setTimeout(() => setToast(null), toast.tone === 'error' ? 8000 : 3500)
    return () => clearTimeout(timer)
  }, [toast])

  /**
   * Run a change against the server, then reload the menu so every screen shows
   * exactly what is now in Supabase. Returns true on success.
   */
  const run = useCallback(async (action, successMessage) => {
    try {
      await action()
      if (successMessage) setToast({ tone: 'success', text: successMessage })
      await reload()
      return true
    } catch (err) {
      setToast({ tone: 'error', text: err.message })
      return false
    }
  }, [reload])

  async function signOut() {
    await post('/auth/logout').catch(() => {})
    setSignedIn(false)
    setCatalog(null)
  }

  if (signedIn === null) return <div className="centerScreen"><p className="muted">Loading…</p></div>
  if (!signedIn) return <LoginPage onSignedIn={handleSignedIn} />

  const props = { catalog, run, reload }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brandMark" aria-hidden="true">🦎</span>
          <div><strong>Wana Iguana</strong><span>Owner dashboard</span></div>
        </div>
        <nav aria-label="Dashboard">
          {PAGES.map(item => (
            <a key={item.id} href={`#/${item.id}`} className={`navLink${page === item.id ? ' isCurrent' : ''}`}
              aria-current={page === item.id ? 'page' : undefined}>
              <span aria-hidden="true">{item.icon}</span>{item.label}
            </a>
          ))}
        </nav>
        <button type="button" className="signOut" onClick={signOut}>Sign out</button>
      </aside>

      <main className="main">
        {loadError && (
          <div className="alert" role="alert">
            <p><strong>Could not load the menu from Supabase.</strong> {loadError}</p>
            <button type="button" className="button" onClick={reload}>Try again</button>
          </div>
        )}
        {!catalog && !loadError && <p className="muted">Loading the menu from Supabase…</p>}
        {catalog && page === 'overview' && <OverviewPage {...props} />}
        {catalog && page === 'menu' && <MenuPage {...props} />}
        {catalog && page === 'addons' && <AddOnsPage {...props} />}
        {page === 'orders' && <OrdersPage />}
      </main>

      {toast && (
        <div ref={toastRef} popover="manual" key={toast.text} className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
          <span>{toast.text}</span>
          <button type="button" className="iconButton" onClick={() => setToast(null)} aria-label="Dismiss">✕</button>
        </div>
      )}
    </div>
  )
}
