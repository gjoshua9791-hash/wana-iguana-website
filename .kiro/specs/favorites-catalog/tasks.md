# Implementation Plan — Feature 4: Database-back the Favorites category

## Overview

Draft for team review. Implements `requirements.md` + `design.md` (same folder),
building on Features 1–3. All restaurant rules are confirmed; the backend work is a
single additive seed plus verification, reusing the shipped category API, schema, and
per-option `doublePortion` model unchanged.

**Legend:** **AC refs** (requirements), **Files**, **Depends on**, **Done when**,
**Manual step? 🔧**. Tasks are numbered `1`–`10`; each title keeps a short track id
(C0, B1, …). **Depends on** lists prerequisite task numbers (track id in parentheses).

### Ownership tracks

- **Track C (confirmation):** restaurant answers — complete.
- **Track B (backend owner):** everything under `server/` — the seed migration, runner
  list, migration docs, and backend verification. No `src/` edits.
- **Track F (frontend owner, the teammate):** everything under `src/` — render the
  Favorites category with the generalized card. No `server/` edits.
- **Track R (operator):** the shared-Supabase rollout of the seed. Not code; performed
  by the migration operator. Not authorized by this document's planning.
- **Shared contract = the API JSON in `design.md` §3.** Agree it before B and F diverge.

### Guardrails (every task)

- **Reuse, don't rebuild.** The category route/query/mapper already handle any category,
  multiple groups, and per-option `doublePortion` — do not fork them.
- **Additive migration only.** Never edit `0001`–`0009`. The new `0010` seed is tracked
  by the ledger and appended to the runner's fixed list.
- **All pricing lives in DB data.** Base prices, option deltas, and second-portion
  amounts are seeded rows; the frontend hard-codes no amount.
- **No new schema column** (per design §4): existing columns express every rule.
- **Preserve Features 1–3:** Original Tacos and Burritos render unchanged; build/lint
  and existing tests pass.

---

## Tasks

### Track C — Restaurant confirmation (COMPLETE)

- [x] 1. C0 — Confirm Favorites base prices, protein choices, add-ons, doubling — DONE
All nine base prices and all rules confirmed in `requirements.md` §Confirmed rules,
including the final value (quesadilla/Mexican-Nachos second portion +299 meat / +349
quesadilla seafood). No taco/burrito charge auto-carried.
- **AC refs:** all
- **Depends on:** — (restaurant conversation)
- **Done when:** every rule recorded; no open pricing question remains.
- **Manual step?** 🔧 Yes — restaurant conversation (completed).

### Track B — Backend (all under `server/`)

- [x] 2. B1 — Seed migration `0010_seed_favorites.sql` — DONE
Author the additive seed per design §2: nine items + default variants; the four
required protein groups; the shared `quesadilla-addon`, `nachos-addon`,
`chicken-nachos-extra`, and `deluxe-tortilla` groups; options with confirmed deltas and
`double_portion_price_delta_cents` (meats 299; Fajitas/quesadilla seafood 349; grilled
veggies / tortilla prep / Taquitos NULL); and the variant↔group links with limits.
- **AC refs:** all item/price/selection rules
- **Files:** `server/migrations/0010_seed_favorites.sql` (new).
- **Depends on:** 1 (C0)
- **Done when:** only confirmed rows seeded; `category='favorites'`, `sort_order` in
  display order; limits 1/1 for protein+tortilla, 0/1 for add-ons; `double_meat_*` NULL/
  FALSE throughout; schema-qualified; `ON CONFLICT DO NOTHING`; transaction body (no
  BEGIN/COMMIT); `0001`–`0009` untouched.
- **Manual step?** No (applying is task 10 / R1).

- [x] 3. B2 — Extend the runner list + migration README — DONE
- **AC refs:** rollout integrity
- **Files:** `server/migrations/run_migrations.sh` — append `0010_seed_favorites.sql`
  to the `MIGRATIONS` array (and header comment). `server/migrations/README.md` —
  append 0010 to the apply-order table.
- **Depends on:** 2 (B1)
- **Done when:** `run_migrations.sh --dry-run` lists `0010` as `APPLY:` and the ledger
  prefix validator accepts the current ledger.
- **Manual step?** No.

- [x] 4. B3 — Extend the pure mapper test with Favorites cases — DONE (15/15 pass)
- **AC refs:** contract shape
- **Files:** `server/verify_d2_mapper.mjs` — add Favorites-shaped rows (multi-group item
  with tortilla prep + optional add-on; plain item with no groups; options with
  `doublePortion` present and null). No production code change.
- **Depends on:** 2 (B1)
- **Done when:** new cases pass and all existing taco/burrito mapper cases still pass
  (regression).
- **Manual step?** No.

- [x] 5. B4 — Injected HTTP test `server/verify_f4_http.mjs` — DONE (10/10 pass)
- **AC refs:** contract, selection rules
- **Files:** `server/verify_f4_http.mjs` (new) — drive the real route via
  `createCategoryRouter(deps)` with canned Favorites rows (no DB, no TLS). Assert nine
  items in order; Shrimp Cocktail `modifierGroups: []`; Fajitas shrimp delta 350 /
  `doublePortion 349`; `quesadilla-addon` is `min 0 / max 1` with the mixed option set;
  grilled veggies `doublePortion: null`.
- **Depends on:** 2 (B1)
- **Done when:** the injected test passes and is clearly distinguished from DB-backed
  tests; `verify_f3_http.mjs` / `verify_f2_http.mjs` still pass.
- **Manual step?** No.

- [x] 6. B5 — Isolated-DB harness `server/migrations/verify_f4_favorites.sh` — DONE (user-executed, private disposable cluster)
- **AC refs:** all data rules + regression
- **Files:** `server/migrations/verify_f4_favorites.sh` (new) — against throwaway local
  DBs only (never Supabase), mirror `verify_f3_burritos.sh`: fresh apply `0001`–`0010`
  and upgrade apply `0001`–`0009` then runner adds `0010`. Assert items/prices, every
  group/option/link id + delta + limit + `double_portion` from design §2, the confirmed
  price examples, and **Original Tacos + Burritos unchanged** on both paths.
- **Status: DONE (user-executed).** The hardened harness uses a PRIVATE, DISPOSABLE
  PostgreSQL cluster (its own `initdb` PGDATA on a unique loopback port; never the
  retained :5432 cluster), gated behind `F4_ALLOW_PRIVATE_CLUSTER=1`, with cluster
  identity verified (`show port` + `show data_directory`) before any CREATE/migration,
  checked existence/runner/ledger-init status, and fail-safe teardown that removes
  PGDATA only when the server is confirmed stopped. The user ran it on PostgreSQL
  18.6: fresh install applied 0001–0010; upgrade skipped 0001–0009 and applied only
  0010; Favorites assertions passed; Tacos/Burritos items/variants/groups/options/links
  unchanged; repeat runner applied nothing; cluster stopped, PGDATA removed, exit 0.
  Recorded in `server/VERIFICATION.md` (Feature 4 — isolated-cluster result).
- **Depends on:** 2 (B1), 3 (B2)
- **Done when:** both paths pass; regression on Tacos/Burritos holds; teardown removes
  only this run's created resources. **Met.**
- **Manual step?** No (private local cluster) — executed by the user.

- [x] 7. B6 — Read-only preflight `server/migrations/preflight_0010_readonly.sql` — DONE
- **AC refs:** safe rollout
- **Files:** `server/migrations/preflight_0010_readonly.sql` (new) — SELECT-only, mirror
  `preflight_0008_0009_readonly.sql`: assert ledger `0001`–`0009`; all Favorites item/
  variant/group/option/link ids absent (collision check); Original Tacos + Burritos
  baselines intact; `current_user` sanity. Placeholders only; no credentials.
- **Depends on:** 2 (B1)
- **Done when:** the script is SELECT-only (creates/alters/drops nothing) and its
  expected pre-rollout output is documented inline.
- **Manual step?** No to author; the operator runs it in task 10.

### Track F — Frontend (all under `src/`, owned by the teammate)

- [ ] 8. F1 — Render the Favorites category with the generalized card
Reuse the generalized multi-group card (per-option `doublePortion` control; required
choose-one; optional "None" for 0/1 groups). Add the Favorites-specific situations from
design §5: a zero-cost required tortilla choice, and an optional add-on group that mixes
meat/veggies/seafood under one `max 1` control (mutual exclusion from `max_select`).
- **AC refs:** rendering + selection rules
- **Files:** `src/` (card/section/hook as the Burritos frontend established).
- **Depends on:** 5 (B4 — the injected HTTP example is the contract proof); the shared
  contract (design §3, not a task); **and the generalized Burritos frontend components**
  (the multi-group card, `useCategory(slug)` hook, and configured-price helper — owned
  by the teammate, Burritos spec). This is an **external cross-feature dependency**:
  F1/F2 cannot start until those components exist and are merged (design §5). Not
  expressible as a Favorites task number; tracked here as a hard prerequisite.
- **Done when:** Favorites renders in API order; required protein must be chosen;
  optional add-on allows exactly one or none; no amount hard-coded (all from the API);
  Tacos/Burritos rendering unchanged.
- **Manual step?** No (browser verification in F2).

- [ ] 9. F2 — Favorites price + selection checks (incl. regression)
- **AC refs:** price examples, mutual exclusion, included-veggies rule
- **Files:** `src/` tests near the existing frontend test setup.
- **Depends on:** 8 (F1)
- **Done when:** configured totals match `requirements.md` §Confirmed price examples
  exactly (e.g. Quesadilla Deluxe double steak 1647, double shrimp 1747; Fajitas double
  shrimp 2598); veggies-and-protein cannot both be selected; Supreme shows included
  veggies regardless of add-on; Tacos/Burritos frontend tests still pass.
- **Manual step?** 🔧 Partly (browser spot-check is user-performed).

### Track R — Operator rollout (shared Supabase)

- [x] 10. R1 — 🔧 Apply `0010` to shared Supabase (operator, tracked) — DONE (user-executed)
Per design §7: preflight (read-only) → dry-run → apply. Seed-only, so no
schema-before-code hazard.
- **AC refs:** rollout
- **Files:** none (operator action); ledger records `0010`.
- **Depends on:** 3 (B2), 4 (B3), 5 (B4), 6 (B5), 7 (B6)
- **Done when:** `preflight_0010_readonly.sql` shows the expected pre-rollout baseline;
  dry-run shows SKIP `0001`–`0009` / APPLY `0010`; a real run records `0010` (ledger =
  `0001`–`0010`); a read-only SELECT confirms the seeded rows; access controls unchanged.
- **Manual step?** 🔧 Yes — the **operator** applied this to shared Supabase.
- **Result (user-executed):** preflight passed (ledger 0001–0009, no Favorites
  collisions, Tacos/Burritos baselines matched); 0010 applied, ledger now 0001–0010;
  follow-up dry-run skipped all ten; post-rollout SELECT returned nine Favorites with
  confirmed base prices and expected modifier-group counts; user opened
  `/api/menu/categories/favorites` (live API check) and confirmed all nine items with
  the expected modifier/doublePortion data via screenshot. Recorded in
  `server/VERIFICATION.md` (Feature 4 — shared Supabase rollout).

---

## Task Dependency Graph

Execution waves derived strictly from each task's **Depends on** field (no new edges).
The "shared contract" (design §3) is a prerequisite for Track F but is not a numbered
task. The machine-readable graph is a top-level `waves` array; each entry is
`{ "id": <wave number>, "tasks": [<task numbers>] }`.

- **Wave 1:** 1 (C0)
- **Wave 2:** 2 (B1)
- **Wave 3:** 3 (B2), 4 (B3), 5 (B4), 7 (B6)
- **Wave 4:** 6 (B5), 8 (F1)
- **Wave 5:** 9 (F2), 10 (R1)

Backend (`B*`) runs after the seed exists; the teammate's frontend (`F1`/`F2`) builds
against the contract proven by task 5; the operator rollout (`R1`) runs only after the
backend seed, runner, preflight, and verification are done.

```json
{
  "waves": [
    { "id": 1, "tasks": ["1"] },
    { "id": 2, "tasks": ["2"] },
    { "id": 3, "tasks": ["3", "4", "5", "7"] },
    { "id": 4, "tasks": ["6", "8"] },
    { "id": 5, "tasks": ["9", "10"] }
  ]
}
```

---

## Notes

### Out of scope (do not build here)

Other categories; cart/checkout/pricing-submission/orders/payments/loyalty/accounts/
auth; admin editing; modifier archival; any runtime write path; migrating other
features' double-portion data; any Favorites rule not restaurant-confirmed.

### Ownership and authorization reminders

- Task 10 (R1) is executed by the **migration operator** against shared Supabase, in the
  order in `design.md` §7 (preflight → dry-run → apply 0010). Planning does not run it.
- Tasks 8–9 (F1–F2) are the **teammate's** frontend work (all under `src/`). This
  backend plan does not implement them.
- The next migration number is **0010** (current head `0009_seed_burritos.sql`),
  verified against `server/migrations/` and the runner's `MIGRATIONS` array.
