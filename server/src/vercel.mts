/**
 * Vercel Express service entrypoint — EXPERIMENTAL deployment fix (unverified).
 *
 * Confirmed problem: Vercel's Node builder compiled the TypeScript entrypoint
 * (`src/index.ts`) and emitted a function whose `index.js` contains ES-module
 * `import` syntax, but Node loaded it as CommonJS, throwing:
 *   SyntaxError: Cannot use import statement outside a module
 * Per Vercel's Node runtime docs, the builder compiles ES-module syntax in a
 * `.js` file to CommonJS unless the file is `.mjs` or the nearest `package.json`
 * in the emitted bundle declares `"type": "module"`; the bundle's adjacent
 * `package.json` did not carry that flag. That ESM-emitted / CJS-loaded mismatch
 * is the confirmed cause.
 *
 * Unverified hypothesis (this file): making the ENTRYPOINT a `.mjs` (an `.mts`
 * source compiles to `.mjs`) makes Node treat the entry module as ESM. This does
 * NOT by itself change how its imported `.js` files are classified — each
 * imported `.js` (index.js, db.js, config.js, menu/*.js) still resolves its own
 * module type from its own nearest `package.json` in the bundle. Whether an
 * `.mjs` entry leads the Vercel builder to emit/classify the whole compiled graph
 * as ESM has NOT been confirmed against the actual builder (the Vercel CLI was
 * unavailable in this environment). If the imported `.js` files still load as
 * CommonJS in the bundle, this wrapper will not fix the crash and a different
 * approach (e.g. ensuring `"type": "module"` in the emitted bundle, or `.mjs`
 * output for the whole compiled tree) will be needed. Validate on a Vercel
 * preview deployment before relying on it.
 *
 * This file is a thin re-export only. All application behavior lives in
 * `./index.ts`: `createApp()`, lazy database initialization, the `/health` and
 * menu routes, and the local `node dist/index.js` startup path are unchanged and
 * untouched. Importing this module does NOT open a database connection (the pool
 * is created lazily on first query); it re-exports the app `createApp()` builds.
 */
export { default, createApp } from './index.js'
