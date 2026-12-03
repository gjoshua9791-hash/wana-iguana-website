import { useState } from 'react'
import { post } from '../lib/api.js'

export default function LoginPage({ onSignedIn }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await post('/auth/login', { password })
      onSignedIn()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="centerScreen loginScreen">
      <form className="loginCard" onSubmit={submit}>
        <span className="brandMark large" aria-hidden="true">🦎</span>
        <h1>Wana Iguana</h1>
        <p className="muted">Owner dashboard</p>
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" autoFocus required
          value={password} onChange={event => setPassword(event.target.value)} />
        {error && <p className="fieldError" role="alert">{error}</p>}
        <button type="submit" className="button primary" disabled={busy || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  )
}
