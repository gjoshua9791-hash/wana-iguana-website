import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Owner sign-in.
 *
 * There is one owner password (ADMIN_PASSWORD in .env). Signing in sets an
 * HttpOnly cookie holding "<expiry>.<signature>", signed with SESSION_SECRET.
 * The browser's JavaScript cannot read the cookie, and it cannot be forged
 * without the secret. Changing SESSION_SECRET signs everyone out.
 *
 * Repeated wrong passwords from one address are slowed down: after 5 failures
 * in 15 minutes, that address must wait before trying again.
 */

export const COOKIE_NAME = 'wana_admin'
const SESSION_HOURS = 12
const MAX_FAILURES = 5
const FAILURE_WINDOW_MS = 15 * 60 * 1000

function sign(value, secret) {
  return createHmac('sha256', secret).update(value).digest('base64url')
}

function safeEqual(a, b) {
  // Hash both sides so the comparison takes the same time whatever the lengths.
  const ha = createHmac('sha256', 'compare').update(String(a)).digest()
  const hb = createHmac('sha256', 'compare').update(String(b)).digest()
  return timingSafeEqual(ha, hb)
}

export function createAuth({ adminPassword, sessionSecret, secureCookies, now = () => Date.now() }) {
  const failures = new Map() // ip -> { count, firstAt }

  function issueToken() {
    const expires = String(now() + SESSION_HOURS * 3600 * 1000)
    return `${expires}.${sign(expires, sessionSecret)}`
  }

  function isValidToken(token) {
    if (typeof token !== 'string') return false
    const [expires, signature] = token.split('.')
    if (!expires || !signature || !/^\d+$/.test(expires)) return false
    if (!safeEqual(signature, sign(expires, sessionSecret))) return false
    return Number(expires) > now()
  }

  function readCookie(req) {
    const header = req.headers.cookie ?? ''
    for (const part of header.split(';')) {
      const [name, ...rest] = part.trim().split('=')
      if (name === COOKIE_NAME) return decodeURIComponent(rest.join('='))
    }
    return null
  }

  function cookie(value, maxAgeSeconds) {
    return [
      `${COOKIE_NAME}=${encodeURIComponent(value)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      `Max-Age=${maxAgeSeconds}`,
      secureCookies ? 'Secure' : null,
    ].filter(Boolean).join('; ')
  }

  function tooManyFailures(ip) {
    const entry = failures.get(ip)
    if (!entry) return false
    if (now() - entry.firstAt > FAILURE_WINDOW_MS) {
      failures.delete(ip)
      return false
    }
    return entry.count >= MAX_FAILURES
  }

  function recordFailure(ip) {
    const entry = failures.get(ip)
    if (!entry || now() - entry.firstAt > FAILURE_WINDOW_MS) failures.set(ip, { count: 1, firstAt: now() })
    else entry.count += 1
  }

  return {
    login(req, res) {
      const ip = req.ip ?? 'unknown'
      if (tooManyFailures(ip)) {
        res.status(429).json({ error: 'too_many_attempts', message: 'Too many wrong passwords. Wait 15 minutes and try again.' })
        return
      }
      const password = req.body?.password
      if (typeof password !== 'string' || !safeEqual(password, adminPassword)) {
        recordFailure(ip)
        res.status(401).json({ error: 'wrong_password', message: 'That password is not right.' })
        return
      }
      failures.delete(ip)
      res.setHeader('Set-Cookie', cookie(issueToken(), SESSION_HOURS * 3600))
      res.json({ ok: true })
    },

    logout(_req, res) {
      res.setHeader('Set-Cookie', cookie('', 0))
      res.json({ ok: true })
    },

    isSignedIn: req => isValidToken(readCookie(req)),

    /** Express middleware: let the request through only with a valid session. */
    requireOwner(req, res, next) {
      if (isValidToken(readCookie(req))) return next()
      res.status(401).json({ error: 'signed_out', message: 'Please sign in again.' })
    },
  }
}
