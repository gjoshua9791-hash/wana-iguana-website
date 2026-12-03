import { createApp } from './app.js'
import { loadConfig, loadDotEnvIfPresent } from './config.js'
import { createPgDb, sanitizeDbError } from './db.js'

loadDotEnvIfPresent()

let config
try {
  config = loadConfig()
} catch (err) {
  console.error(err.isConfigError ? err.message : err)
  console.error('\nCopy .env.example to .env in the admin-dashboard folder and fill it in.')
  process.exit(1)
}

const db = createPgDb(config.databaseUrl)

// Check the database connection once at startup so a wrong password shows up
// here instead of as a confusing error in the browser.
try {
  await db.query('SELECT 1 FROM public.menu_item LIMIT 1')
  console.log('Connected to the Supabase menu tables.')
} catch (err) {
  console.error(`Could not read the menu tables: ${sanitizeDbError(err)}`)
  console.error('Check DATABASE_URL in .env (see .env.example). The server will keep running and retry on each request.')
}

createApp({ db, config }).listen(config.port, () => {
  console.log(`Wana Iguana admin dashboard API on http://localhost:${config.port}`)
})
