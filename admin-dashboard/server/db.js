import pg from 'pg'
import { readFileSync } from 'node:fs'

/**
 * Database access for the dashboard.
 *
 * The rest of the server talks to a small `db` object with two methods:
 *   db.query(sql, params)  -> { rows }
 *   db.tx(async t => ...)  -> runs t.query(...) calls inside ONE transaction;
 *                             if anything throws, every change is rolled back.
 *
 * Production wraps a `pg` Pool connected to Supabase. Tests wrap PGlite (an
 * in-process Postgres) with the same two methods, so the exact same SQL is tested.
 *
 * TLS certificate checking is always on. If your network needs Supabase's CA
 * certificate, set DB_CA_CERT to the downloaded file's path.
 */

function tlsConfig() {
  const tls = { rejectUnauthorized: true }
  const ca = process.env.DB_CA_CERT?.trim()
  // Either the path to the downloaded certificate file, or (on hosts such as
  // Vercel, which have no such file) the certificate text itself.
  if (ca) tls.ca = ca.startsWith('-----BEGIN') ? ca.replace(/\\n/g, '\n') : readFileSync(ca, 'utf8')
  return tls
}

export function createPgDb(databaseUrl) {
  const url = new URL(databaseUrl)
  const pool = new pg.Pool({
    host: url.hostname,
    port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, '') || 'postgres',
    ssl: tlsConfig(),
    max: 5,
    connectionTimeoutMillis: 8000,
  })
  // An idle client losing its connection must not crash the server.
  pool.on('error', err => console.error('database pool error:', sanitizeDbError(err)))

  return {
    query: (sql, params = []) => pool.query(sql, params),
    async tx(work) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await work({ query: (sql, params = []) => client.query(sql, params) })
        await client.query('COMMIT')
        return result
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

/** One-line description of a database error with any connection string or password removed. */
export function sanitizeDbError(err) {
  const code = typeof err?.code === 'string' ? ` code=${err.code}` : ''
  let message = String(err?.message ?? err)
  if (process.env.DATABASE_URL) message = message.split(process.env.DATABASE_URL).join('[DATABASE_URL]')
  message = message
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[connection-uri]')
    .replace(/\/\/[^\s:@/]+:[^\s:@/]+@/g, '//[redacted]@')
  return `${err?.name ?? 'Error'}${code}: ${message}`
}
