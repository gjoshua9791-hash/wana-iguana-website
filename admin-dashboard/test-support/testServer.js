import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createApp } from '../server/app.js'

/**
 * Test database: PGlite (a real Postgres running inside Node), built from the
 * project's own migration files so the tests run against the same tables,
 * constraints, unique index and seed data as Supabase. Nothing here connects
 * to Supabase.
 *
 * 0003_access_policies is skipped: it only creates roles and grants, which
 * PGlite's single user does not need.
 */

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'server', 'migrations')
const MIGRATIONS = [
  '0001_create_catalog.sql',
  '0002_one_active_default.sql',
  '0004_seed_taco_suave.sql',
  '0005_menu_item_category.sql',
  '0006_double_meat_columns.sql',
  '0007_seed_original_tacos.sql',
  '0008_double_portion_column.sql',
  '0009_seed_burritos.sql',
  '0010_seed_favorites.sql',
  '0011_seed_kids_menu.sql',
]

export const PASSWORD = 'test-owner-password'

export async function createTestDb() {
  const pg = new PGlite()
  for (const file of MIGRATIONS) {
    await pg.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))
  }
  return {
    pg,
    query: (sql, params = []) => pg.query(sql, params),
    tx: work => pg.transaction(t => work({ query: (sql, params = []) => t.query(sql, params) })),
  }
}

/** Start the dashboard API on a random port against a fresh test database. */
export async function startTestServer() {
  const db = await createTestDb()
  const app = createApp({
    db,
    config: { adminPassword: PASSWORD, sessionSecret: 'x'.repeat(40), secureCookies: false },
  })
  const server = await new Promise(resolve => {
    const s = app.listen(0, () => resolve(s))
  })
  const base = `http://127.0.0.1:${server.address().port}`
  let cookie = ''

  async function call(method, url, body, { json = true } = {}) {
    const headers = { cookie }
    if (body !== undefined) headers['content-type'] = json ? 'application/json' : 'text/plain'
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : (json ? JSON.stringify(body) : body) })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    const data = await res.json().catch(() => null)
    return { status: res.status, data }
  }

  return {
    db,
    call,
    login: () => call('POST', '/api/auth/login', { password: PASSWORD }),
    close: async () => {
      await new Promise(resolve => server.close(resolve))
      await db.pg.close()
    },
  }
}
