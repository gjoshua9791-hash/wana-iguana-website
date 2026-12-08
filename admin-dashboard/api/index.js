// Vercel entry point for the dashboard's API.
//
// On Vercel the built pages (dist/) are served as static files, and vercel.json
// sends every /api/* request here. This runs the same Express app as
// `npm start` (server/app.js); only the startup differs.
//
// Settings come from the Vercel project's Environment Variables, with the same
// names as .env.example. There is no .env file on Vercel.
import { createApp } from '../server/app.js'
import { loadConfig } from '../server/config.js'
import { createPgDb } from '../server/db.js'

let handler
try {
  const config = loadConfig()
  handler = createApp({ db: createPgDb(config.databaseUrl), config })
} catch (err) {
  // Missing or invalid settings: say which ones in the Vercel logs (values are
  // never printed) and answer every request with a clear error instead of crashing.
  console.error(err.isConfigError ? err.message : err)
  handler = (_req, res) => {
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({
      error: 'not_configured',
      message: 'The dashboard server is not configured. Check the Vercel project\'s Environment Variables (see the logs).',
    }))
  }
}

export default handler
