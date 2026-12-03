import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAuth, COOKIE_NAME } from '../server/auth.js'

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: null,
    status(code) { this.statusCode = code; return this },
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    json(body) { this.body = body; return this },
  }
}

function setup() {
  let clock = 1_000_000
  const auth = createAuth({ adminPassword: 'correct-horse', sessionSecret: 's'.repeat(40), secureCookies: false, now: () => clock })
  return { auth, advance: ms => { clock += ms } }
}

const login = (auth, password, ip = '1.2.3.4') => {
  const res = fakeRes()
  auth.login({ ip, body: { password }, headers: {} }, res)
  return res
}

const cookieFrom = res => res.headers['set-cookie'].split(';')[0]

test('five wrong passwords lock that address out for 15 minutes, even with the right password', () => {
  const { auth, advance } = setup()
  for (let i = 0; i < 5; i += 1) assert.equal(login(auth, 'wrong').statusCode, 401)
  assert.equal(login(auth, 'correct-horse').statusCode, 429)
  assert.equal(login(auth, 'correct-horse', '5.6.7.8').statusCode, 200, 'other addresses are unaffected')
  advance(15 * 60 * 1000 + 1)
  assert.equal(login(auth, 'correct-horse').statusCode, 200)
})

test('sessions expire after 12 hours', () => {
  const { auth, advance } = setup()
  const req = { headers: { cookie: cookieFrom(login(auth, 'correct-horse')) } }
  assert.equal(auth.isSignedIn(req), true)
  advance(12 * 3600 * 1000 + 1)
  assert.equal(auth.isSignedIn(req), false)
})

test('a tampered or made-up session cookie is rejected', () => {
  const { auth } = setup()
  const [name, token] = cookieFrom(login(auth, 'correct-horse')).split('=')
  const [expires, sig] = decodeURIComponent(token).split('.')
  const later = String(Number(expires) + 999999999)
  assert.equal(auth.isSignedIn({ headers: { cookie: `${name}=${later}.${sig}` } }), false)
  assert.equal(auth.isSignedIn({ headers: { cookie: `${COOKIE_NAME}=99999999999999.fake` } }), false)
  assert.equal(auth.isSignedIn({ headers: {} }), false)
})

test('the session cookie cannot be read by page scripts or sent by other sites', () => {
  const { auth } = setup()
  const header = login(auth, 'correct-horse').headers['set-cookie']
  assert.match(header, /HttpOnly/)
  assert.match(header, /SameSite=Strict/)
})
