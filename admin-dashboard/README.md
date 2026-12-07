# Wana Iguana — Owner Dashboard

A separate website, apart from the public food site, where the owner can change the
menu stored in Supabase and see statistics about it. Changes show on the food
website the next time a customer loads the menu. There is no rebuild or redeploy.

| Page | What it does |
|---|---|
| **Overview** | Menu statistics: item counts, what is live on the website, average and median price, prices by category, price spread, most customizable items, highest and lowest priced, add-on pricing, and a **Menu health** check that flags anything that would break or hide an item on the website. A *Sales & orders* section holds placeholders for order statistics. |
| **Menu items** | Search and filter all items; add, edit, hide/show, delete, and reorder them. The item editor covers the name, description and category, **sizes and prices** (including which size is the default), and which **add-on groups** the item offers (min/max picks, double-meat price). |
| **Add-on groups** | Shared choice groups such as "Burrito protein" or "Kids drink": rename them, and add, edit or delete choices (extra charge, double-portion price, double-meat availability, order). |
| **Orders** | Placeholder. See [Order statistics](#order-statistics-not-yet-available). |

## How it connects to Supabase

```
Browser (dashboard pages)  ──►  dashboard server (server/)  ──►  Supabase Postgres
        no secrets               holds DATABASE_URL, checks         existing menu tables
                                 the owner's sign-in                 (rows only)
```

- The dashboard **only reads and changes rows** in the existing tables
  (`menu_item`, `item_variant`, `modifier_group`, `modifier_option`,
  `variant_modifier_group`). It never creates or alters tables, columns, policies or roles.
- Every change that touches several rows runs in **one database transaction**.
  Examples are creating an item with its price, switching the default size, and deleting an
  item. If any step fails, nothing is changed.
- The server checks every value before saving. The database's own rules (no negative
  prices, at most one default size per item, and so on) still apply as a final guard.
- The database password stays on the server. The browser only gets a signed,
  HttpOnly sign-in cookie. Five wrong passwords lock an address out for 15 minutes.

### Why it needs its own database login

The food website's server connects as `wana_menu_app`, which can **only read**
(migration `0003_access_policies.sql`). The dashboard has to write, so it uses
the project's `postgres` user through the Supabase Session pooler. That login can
already change rows, so no database change was needed. Keep the password secret:
only the dashboard server's `.env` file should hold it.

## Setup

Requires Node 20.19+, 22.13+ or 24+.

```bash
cd admin-dashboard
npm install
cp .env.example .env      # then fill in .env (instructions inside)
```

`.env` needs:

| Variable | What to put |
|---|---|
| `DATABASE_URL` | Supabase → **Connect** → **Session pooler** URI, with your database password filled in. |
| `ADMIN_PASSWORD` | The password the owner will type to sign in (10+ characters). |
| `SESSION_SECRET` | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

### Run it

```bash
npm run dev        # development: http://localhost:5180 (the food site uses 5173/5174)
```

For production-style use:

```bash
npm run build
npm start          # serves the dashboard and its API on http://localhost:3002
```

If you put it on the internet, serve it over **HTTPS** and set `COOKIE_SECURE=true`.

### Try it without touching live data

```bash
npm run build
npm run demo       # http://localhost:3002, password: demo-password
```

Demo mode runs the full dashboard against a temporary in-memory copy of the menu,
built from `../server/migrations/*.sql`. Every change disappears when you stop it.
This is useful for presentations.

## Deploy to Vercel

The dashboard is deployed as its **own Vercel project**, separate from the food
website (whose setup is the `vercel.json` at the repo root). The two never talk
to each other directly: the dashboard writes the menu to Supabase and the website
reads it from there, so they stay connected as long as both use the same
Supabase project.

`vercel.json` in this folder builds the pages with Vite and sends every `/api/*`
request to `api/index.js`, which runs the same Express app as `npm start`.

1. In Vercel: **Add New → Project**, import this repository.
2. **Root Directory**: `admin-dashboard`. The Framework Preset should show **Vite**
   (if it says "Services", change it to Vite).
3. **Environment Variables** (Settings → Environment Variables):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Same as your local `.env` (the `postgres` login, same Supabase project as the website). |
   | `ADMIN_PASSWORD` | Same as your local `.env`. |
   | `SESSION_SECRET` | Same as your local `.env`, or a new one (signs everyone out). |
   | `COOKIE_SECURE` | `true` (Vercel serves over HTTPS). |
   | `DB_CA_CERT` | The **contents** of `prod-ca-2021.crt`, from `-----BEGIN CERTIFICATE-----` to `-----END CERTIFICATE-----`. Not a file path: Vercel has no copy of the file. |

   Do not set `PORT`.
4. **Deploy**. Open the Vercel URL, sign in, change an item in a live category,
   and reload the food website: the change should appear.

If the dashboard says it is not configured, the Vercel logs name the missing or
invalid variable. If you see database connection errors under load, use the
Supabase **Transaction pooler** URI (port 6543) for `DATABASE_URL`.

## What shows on the food website

The food website reads **Original Tacos, Burritos, Favorites and Kids Menu** from
Supabase. Its other categories still come from its built-in file `src/data/menu.js`.
If you create an item in a category the website doesn't read, the dashboard saves it
but marks the category **"Not live on website"** and warns you first. If the website
starts reading more categories, add them to `LIVE_CATEGORIES` in `src/lib/website.js`.

A new item appears on the website when it is **Shown**, has an **available default
size**, and is in a live category. The item editor's status line shows whether
each item meets all three.

## Order statistics (not yet available)

The database has no orders table, and the food website's cart is never sent to
the restaurant. Statistics such as most ordered items, revenue, average order
value, busiest hours and popular add-ons are shown as **placeholders**. They need
two things first:

1. An orders table (a database change that needs approval), and
2. The website saving each order to it (online checkout).

## Tests

```bash
npm test     # API, sign-in, statistics, and price parsing
npm run lint
```

The API tests run every add, edit and delete against **PGlite**, a real Postgres
engine inside Node, built from the project's migration files. So they check the
same tables, constraints, unique index and seed data as Supabase, without
connecting to it. After each change, they also run the food website's own menu
queries to confirm the website would show the result correctly.

## Files

```
server/        Express API: app.js (routes), catalog.js (all SQL), validate.js,
               auth.js (sign-in), db.js (Supabase connection), index.js (start)
src/           React dashboard: pages/, components/, lib/ (stats, prices, API calls)
test/          node:test suites      test-support/  PGlite test database
scripts/       dev.js (run server + Vite together), demo.js (demo mode)
api/           index.js (Vercel entry point for the API)    vercel.json  Vercel settings
```
