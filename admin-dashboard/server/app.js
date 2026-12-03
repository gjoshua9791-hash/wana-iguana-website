import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import * as catalog from './catalog.js'
import * as v from './validate.js'
import { createAuth } from './auth.js'
import { sanitizeDbError } from './db.js'

/**
 * The dashboard's HTTP API. Everything under /api except sign-in needs the
 * owner's session. In production the same server also serves the built
 * dashboard pages from ../dist.
 */

const DIST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')

/** Database errors that the owner can act on, turned into plain-language messages. */
function explainDbError(err) {
  switch (err?.code) {
    case '23505':
      return new v.AppError(409, 'conflict', 'That would create a duplicate (for example two default sizes for one item). Refresh and try again.')
    case '23503':
      return new v.AppError(409, 'conflict', 'Something else on the menu still uses this, so it cannot be removed yet.')
    case '23514':
    case '23502':
      return new v.AppError(400, 'invalid_input', 'The database rejected one of the values (for example a negative price).')
    default:
      return null
  }
}

export function createApp({ db, config }) {
  const app = express()
  const auth = createAuth(config)

  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'same-origin')
    next()
  })
  app.use(express.json({ limit: '64kb' }))

  // POST/PUT/PATCH must carry JSON. A plain HTML form on another website can
  // only POST form data, and a cross-site JSON (or DELETE) request needs this
  // server's permission, which it never gives. Together with the SameSite
  // cookie, this stops other websites from making changes on the owner's behalf.
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
      res.status(415).json({ error: 'json_required', message: 'Send changes as JSON.' })
      return
    }
    next()
  })

  app.get('/api/health', (_req, res) => res.json({ ok: true }))
  app.post('/api/auth/login', auth.login)
  app.post('/api/auth/logout', auth.logout)
  app.get('/api/auth/me', (req, res) => res.json({ signedIn: auth.isSignedIn(req) }))

  const api = express.Router()
  api.use(auth.requireOwner)

  const ok = handler => async (req, res) => res.json(await handler(req))
  const id = (req, name) => {
    const value = req.params[name]
    if (!v.isSlug(value)) throw v.notFound('That record')
    return value
  }

  api.get('/catalog', ok(() => catalog.loadCatalog(db)))

  api.post('/items', ok(req => catalog.createItem(db, v.newItemInput(req.body))))
  api.post('/items/reorder', ok(req => catalog.reorderItems(db, v.reorderInput(req.body))))
  api.patch('/items/:itemId', ok(req => catalog.updateItem(db, id(req, 'itemId'), v.itemPatchInput(req.body))))
  api.delete('/items/:itemId', ok(req => catalog.deleteItem(db, id(req, 'itemId'))))

  api.post('/items/:itemId/variants', ok(req => catalog.createVariant(db, id(req, 'itemId'), v.newVariantInput(req.body))))
  api.patch('/variants/:variantId', ok(req => catalog.updateVariant(db, id(req, 'variantId'), v.variantPatchInput(req.body))))
  api.post('/variants/:variantId/make-default', ok(req => catalog.setDefaultVariant(db, id(req, 'variantId'))))
  api.delete('/variants/:variantId', ok(req => catalog.deleteVariant(db, id(req, 'variantId'))))

  api.put('/variants/:variantId/groups/:groupId', ok(req =>
    catalog.upsertLink(db, id(req, 'variantId'), id(req, 'groupId'), v.linkInput(req.body))))
  api.delete('/variants/:variantId/groups/:groupId', ok(req =>
    catalog.deleteLink(db, id(req, 'variantId'), id(req, 'groupId'))))

  api.post('/groups', ok(req => catalog.createGroup(db, v.newGroupInput(req.body))))
  api.patch('/groups/:groupId', ok(req => catalog.updateGroup(db, id(req, 'groupId'), v.groupPatchInput(req.body))))
  api.delete('/groups/:groupId', ok(req => catalog.deleteGroup(db, id(req, 'groupId'))))

  api.post('/groups/:groupId/options', ok(req => catalog.createOption(db, id(req, 'groupId'), v.newOptionInput(req.body))))
  api.patch('/options/:optionId', ok(req => catalog.updateOption(db, id(req, 'optionId'), v.optionPatchInput(req.body))))
  api.delete('/options/:optionId', ok(req => catalog.deleteOption(db, id(req, 'optionId'))))

  app.use('/api', api)
  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found', message: 'Unknown API route.' }))

  // Production: serve the built dashboard. (In development Vite serves it.)
  if (existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR))
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')))
  }

  // Express recognises an error handler by its 4 arguments, so _next must stay.
  app.use((err, req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'invalid_input', message: 'The request was not valid JSON.' })
      return
    }
    const known = err instanceof v.AppError ? err : explainDbError(err)
    if (known) {
      res.status(known.status).json({ error: known.code, message: known.message })
      return
    }
    console.error(`${req.method} ${req.path} failed: ${sanitizeDbError(err)}`)
    res.status(500).json({ error: 'internal_error', message: 'Something went wrong talking to the database. Nothing was changed. Try again in a moment.' })
  })

  return app
}
