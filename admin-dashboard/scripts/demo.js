// Demo mode: runs the full dashboard against a temporary, in-memory copy of the
// menu (built from server/migrations/*.sql), NOT against Supabase. Good for
// trying the dashboard or presenting it without touching live data. Every
// change is thrown away when you stop it.
//
//   npm run build   (once, or after changing the dashboard)
//   npm run demo    then open http://localhost:3002, password: demo-password
import { createApp } from '../server/app.js'
import { createTestDb } from '../test-support/testServer.js'

const port = Number(process.env.PORT) || 3002
const db = await createTestDb()
const app = createApp({ db, config: { adminPassword: 'demo-password', sessionSecret: 'demo-'.repeat(10), secureCookies: false } })

app.listen(port, () => {
  console.log(`DEMO MODE: in-memory copy of the menu. Nothing is saved to Supabase.`)
  console.log(`Open http://localhost:${port}  (password: demo-password)`)
})
