# Implementation Plan — Feature 5: Database-back the Kids Menu category

## Overview

Draft for team review. Implements `requirements.md` + `design.md` (same folder),
building on Features 1–4. All restaurant rules are confirmed; the backend work is a
single additive seed plus verification, reusing the shipped category API, schema, and
multi-group modifier model unchanged.

**Legend:** **AC refs** (requirements), **Files**, **Depends on**, **Done when**,
**Manual step? 🔧**. Tasks are numbered `1`–`10`; each title keeps a short track id
(C0, B1, …). **Depends on** lists prerequisite task numbers (track id in parentheses).

### Ownership tracks

- **Track C (confirmation):** restaurant answers — complete.
- **Track B (backend owner):** everything under `server/` — the seed migration, runner
  list, migration docs, and backend verification. No `src/` edits.
- **Track F (frontend owner, the teammate):** everything under `src/` — render the Kids
  Menu category with the generalized card. No `server/` edits.
- **Track R (operator):** the shared-Supabase rollout of the seed. Not code; performed
  by the migration operator. Not authorized by this planning document.
- **Shared contract = the API JSON in `design.md` §3.** Agree it before B and F diverge.

### Guardrails (every task)

- **Reuse, don't rebuild.** The category route/query/mapper already handle any category,
  multiple groups, and per-option pricing — do not fork them.
- **Additive migration only.** Never edit `0001`–`0010`. The new `0011` seed is tracked
  by the ledger and appended to the runner's fixed list.
- **All pricing lives in DB data.** Base 999, side deltas (fries +99), drink deltas (0),
  and the added-meat +199 are seeded rows; the frontend hard-codes no amount.
- **No new schema column** (per design §4): existing columns express every rule.
- **No seafood, grilled veggies, or double/extra protein** anywhere in Kids.
- **Preserve Features 1–4:** Original Tacos, Burritos, and Favorites render unchanged;
  build/lint and existing tests pass.

---

## Tasks

### Track C — Restaurant confirmation (COMPLETE)

- [x] 1. C0 — Confirm Kids Menu prices, side/drink/protein rules, add-on — DONE
All rules confirmed in `requirements.md` §Confirmed rules: 999 base; required side group
(rice+beans / double rice / double beans at 0, fries +99 replacing both); required drink
group (12 drinks + No Drink, all 0; no bottled water/Gatorade/Jarritos); #1 required
4-meat protein; #2 required both-beef/both-chicken/one-of-each; #3 required free
flour/corn tortilla + optional +199 meat add-on; #4 optional +199 meat add-on; no
seafood/grilled veggies/double protion.
- **AC refs:** all
- **Depends on:** — (restaurant conversation)
- **Done when:** every rule recorded; no open pricing question remains.
- **Manual step?** 🔧 Yes — restaurant conversation (completed).

### Track B — Backend (all under `server/`)

- [x] 2. B1 — Seed migration `0011_seed_kids_menu.sql` — DONE
Author the additive seed per design §2: four items + default variants at 999; the shared
`kids-side` (1/1: rice+beans/double rice/double beans 0, fries +99) and `kids-drink`
(1/1: 12 drinks + No Drink, all 0) groups; per-item `kids-mini-taco-protein` (1/1),
`kids-taquitos-choice` (1/1), `kids-quesadilla-tortilla` (1/1, free); the optional shared
`kids-meat-addon` (0/1, +199) on #3/#4; and the variant↔group links with limits + order.
- **AC refs:** all item/price/selection rules
- **Files:** `server/migrations/0011_seed_kids_menu.sql` (new).
- **Depends on:** 1 (C0)
- **Done when:** only confirmed rows seeded; `category='kids-menu'`, `sort_order` in
  display order; limits 1/1 for side/drink/protein/tortilla, 0/1 for add-on; every
  option `double_meat_available=FALSE`/`double_portion` NULL and every link
  `double_meat_price_delta_cents` NULL; schema-qualified; `ON CONFLICT DO NOTHING`;
  transaction body (no BEGIN/COMMIT); `0001`–`0010` untouched.
- **Manual step?** No (applying is task 10 / R1).

- [x] 3. B2 — Extend the runner list + migration README — DONE
- **AC refs:** rollout integrity
- **Files:** `server/migrations/run_migrations.sh` — append `0011_seed_kids_menu.sql`
  to the `MIGRATIONS` array (and header comment). `server/migrations/README.md` —
  append 0011 to the apply-order table.
- **Depends on:** 2 (B1)
- **Done when:** `run_migrations.sh --dry-run` lists `0011` as `APPLY:` and the ledger
  prefix validator accepts the current ledger.
- **Manual step?** No.

- [x] 4. B3 — Extend the pure mapper test with Kids cases — DONE (17/17 pass)
- **AC refs:** contract shape
- **Files:** `server/verify_d2_mapper.mjs` — add Kids-shaped rows (item with four groups
  protein+add-on+side+drink; optional add-on left unselected; fries 99 vs rice+beans 0;
  No Drink 0). No production code change.
- **Depends on:** 2 (B1)
- **Done when:** new cases pass and all existing taco/burrito/favorites mapper cases
  still pass (regression).
- **Manual step?** No.

- [x] 5. B4 — Injected HTTP test `server/verify_f5_http.mjs` — DONE (9/9 pass)
- **AC refs:** contract, selection rules
- **Files:** `server/verify_f5_http.mjs` (new) — drive the real route via
  `createCategoryRouter(deps)` with canned Kids rows (no DB, no TLS). Assert four items in
  order; Mini Taco required protein group; shared `kids-side` (fries 99, rest 0) and
  `kids-drink` (13 options incl. `kids-drink-none`, all 0); `kids-meat-addon` `min 0 /
  max 1` at 199 on #3/#4 only; #1/#2 have no add-on group.
- **Depends on:** 2 (B1)
- **Done when:** the injected test passes and is clearly distinguished from DB-backed
  tests; `verify_f2_http.mjs`/`verify_f3_http.mjs`/`verify_f4_http.mjs` still pass.
- **Manual step?** No.

- [x] 6. B5 — Isolated-cluster harness `server/migrations/verify_f5_kids.sh` — DONE (user-executed)
- **AC refs:** all data rules + price checks + regression
- **Files:** `server/migrations/verify_f5_kids.sh` (new) — reuse the Feature-4
  private-disposable-cluster harness pattern (own initdb'd PGDATA on a unique loopback
  port; never Supabase, never the retained cluster; checked existence/runner/ledger
  status; cluster-identity check; fail-safe teardown that removes PGDATA only when the
  server is confirmed stopped). Fresh apply `0001`–`0011` and upgrade apply `0001`–`0010`
  then runner adds `0011`. Assert four items + 999 base; every group/option/link id +
  delta + limit from design §2; and the price checks (999 / 1098 / 1198 / 1297) on both
  paths. The existing-category before/after regression snapshots (**Original Tacos +
  Burritos + Favorites** — row-to-JSON of items, variants, groups, options, links) are
  captured and compared on the **upgrade path** (0001–0010 snapshot, apply 0011, re-snapshot).
- **Status: DONE (user-executed; output reviewed by ChatGPT).** Run on PostgreSQL 18.6
  with `TMPDIR=/tmp F5_ALLOW_PRIVATE_CLUSTER=1 bash server/migrations/verify_f5_kids.sh`.
  Fresh install applied 0001–0011; upgrade skipped 0001–0010 and applied only 0011; Kids
  assertions passed on both paths; Tacos/Burritos/Favorites snapshots unchanged on the
  upgrade path; repeat runner applied nothing; cluster shutdown confirmed, temporary
  PGDATA removed, exit code 0. The first attempt failed before any test
  database/migration because the default macOS temp socket path exceeded PostgreSQL's
  103-byte limit (cluster could not start); the fail-safe teardown cleaned up and
  retrying with `TMPDIR=/tmp` passed — **no harness redesign needed** (environment
  socket-path constraint). Recorded in `server/VERIFICATION.md` (Feature 5 —
  isolated-cluster result).
- **Depends on:** 2 (B1), 3 (B2)
- **Done when:** both paths pass on a local run; regression on the three prior
  categories holds; teardown removes only this run's created resources. **Met.**
- **Manual step?** No (private local cluster); opt-in gated like `verify_f4_favorites.sh`.

- [x] 7. B6 — Read-only preflight `server/migrations/preflight_0011_readonly.sql` — DONE
- **AC refs:** safe rollout
- **Files:** `server/migrations/preflight_0011_readonly.sql` (new) — SELECT-only, mirror
  `preflight_0010_readonly.sql`: assert ledger `0001`–`0010`; all Kids item/variant/
  group/option/link ids absent (collision check); Original Tacos / Burritos / Favorites
  baselines intact; `current_user` sanity. Placeholders only; no credentials.
- **Depends on:** 2 (B1)
- **Done when:** the script is SELECT-only (creates/alters/drops nothing) and its
  expected pre-rollout output is documented inline.
- **Manual step?** No to author; the operator runs it in task 10.

### Track F — Frontend (all under `src/`, owned by the teammate)

- [ ] 8. F1 — Render the Kids Menu category with the generalized card
Reuse the generalized multi-group card, the `useCategory(slug)` hook, and the
configured-price helper **being developed for Burritos/Favorites**. Kids adds no new
primitive: several required choose-one groups per item (protein/tortilla + side + drink)
and one optional add-on group (#3/#4) with a "None" state.
- **AC refs:** rendering + selection rules
- **Files:** `src/` (card/section/hook as the Burritos/Favorites frontend establishes).
- **Depends on:** 5 (B4 — the injected HTTP example is the contract proof); the shared
  contract (design §3, not a task); **and the generalized Burritos/Favorites frontend
  components** (multi-group card, `useCategory(slug)`, price helper — teammate-owned).
  External cross-feature dependency: F1/F2 cannot start until those exist and are merged
  (design §5).
- **Done when:** Kids renders in API order; every required group must be chosen; the
  optional add-on allows one or none; no amount hard-coded (all from the API);
  Tacos/Burritos/Favorites rendering unchanged.
- **Manual step?** No (browser verification in F2).

- [ ] 9. F2 — Kids price + selection checks (incl. regression)
- **AC refs:** price examples, required-group + optional-add rules
- **Files:** `src/` tests near the existing frontend test setup.
- **Depends on:** 8 (F1)
- **Done when:** configured totals match `requirements.md` §Confirmed price examples
  exactly (999 / 1098 with fries / 1198 with added meat / 1297 with added meat + fries;
  No Drink and any drink both leave the total unchanged); required side/drink/protein
  must be selected; add-on allows none; Tacos/Burritos/Favorites frontend tests still
  pass.
- **Manual step?** 🔧 Partly (browser spot-check is user-performed).

### Track R — Operator rollout (shared Supabase)

- [x] 10. R1 — 🔧 Apply `0011` to shared Supabase (operator, tracked) — DONE (user-executed)
Per design §7: preflight (read-only) → dry-run → apply. Seed-only, so no
schema-before-code hazard.
- **AC refs:** rollout
- **Files:** none (operator action); ledger records `0011`.
- **Depends on:** 3 (B2), 4 (B3), 5 (B4), 6 (B5), 7 (B6)
- **Done when:** `preflight_0011_readonly.sql` shows the expected pre-rollout baseline;
  dry-run shows SKIP `0001`–`0010` / APPLY `0011`; a real run records `0011` (ledger =
  `0001`–`0011`); a read-only SELECT confirms the seeded rows; access controls unchanged.
- **Manual step?** 🔧 Yes — the **operator** applied this to shared Supabase.
- **Result (user-executed; outputs/API JSON reviewed by ChatGPT):** read-only preflight
  passed (ledger 0001–0010, no Kids id collisions, displayed Tacos/Burritos/Favorites
  baselines matched, operator `postgres`); pre-rollout dry-run skipped 0001–0010 and
  proposed only 0011 (exit 0); 0011 applied on PostgreSQL 17.11 with expected inserts,
  ledger became 0001–0011 (exit 0); post-rollout dry-run skipped all eleven (exit 0);
  the live `GET /api/menu/categories/kids-menu` JSON was retrieved and reviewed (all
  four meals at 999; group counts 3/3/4/3; correct choices/limits; fries +99; optional
  meat +199 on #3/#4 only; all 13 free drinks; double-protein fields disabled). This was
  **API-data verification, not rendered-frontend/browser interaction testing.** Recorded
  in `server/VERIFICATION.md` (Feature 5 — shared Supabase rollout).

---

## Task Dependency Graph

Execution waves derived strictly from each task's **Depends on** field (no new edges).
The "shared contract" (design §3) and the generalized Burritos/Favorites frontend
components are prerequisites for Track F but are not numbered Kids tasks. The
machine-readable graph is a top-level `waves` array; each entry is `{ "id": <wave
number>, "tasks": [<task numbers>] }`.

- **Wave 1:** 1 (C0)
- **Wave 2:** 2 (B1)
- **Wave 3:** 3 (B2), 4 (B3), 5 (B4), 7 (B6)
- **Wave 4:** 6 (B5), 8 (F1)
- **Wave 5:** 9 (F2), 10 (R1)

Backend (`B*`) runs after the seed exists; the teammate's frontend (`F1`/`F2`) builds
against the contract proven by task 5 and the generalized components; the operator
rollout (`R1`) runs only after the backend seed, runner, preflight, and verification are
done.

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
features' data; any Kids rule not restaurant-confirmed.

### Ownership and authorization reminders

- Task 10 (R1) is executed by the **migration operator** against shared Supabase, in the
  order in `design.md` §7 (preflight → dry-run → apply 0011). Planning does not run it.
- Tasks 8–9 (F1–F2) are the **teammate's** frontend work (all under `src/`), reusing the
  generalized Burritos/Favorites components. This backend plan does not implement them.
- The next migration number is **0011** (current head `0010_seed_favorites.sql`),
  verified against `server/migrations/` and the runner's `MIGRATIONS` array.
