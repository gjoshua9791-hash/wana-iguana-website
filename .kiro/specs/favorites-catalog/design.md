# Design — Feature 4: Database-back the Favorites category

## Status

**Draft for team review — PLANNING.** Implements the confirmed rules in
`requirements.md` (same folder). Builds on Features 1–3 and reuses their shipped
backend verbatim. No new schema column; the one new migration is a seed
(`0010_seed_favorites.sql`). This document describes data modeling, the API contract
the data produces, the backend touchpoints, verification, and operator rollout.
Frontend is the teammate's, scoped separately (see §5).

## 1. What already exists (inspected, reused as-is)

Verified against the current `server/` tree — none of this changes for Favorites:

- **Route** `server/src/menu/categoryRouter.ts`: `GET /api/menu/categories/:categoryId`
  is category-generic. `favorites` needs no route change; it returns
  `{ category, items }`, omits items with no active default variant, and 200s an empty
  category as `items: []`.
- **Query** `server/src/menu/queries.ts`: `DEFAULT_VARIANT_SQL` already resolves the
  single active default variant and LEFT JOINs its groups/options, selecting
  `mo.double_portion_price_delta_cents` (added in Feature 3). It supports multiple
  groups per variant and orders by `vmg.sort_order, mo.sort_order`.
- **Mapper** `server/src/menu/mapRows.ts`: emits `MenuItem → modifierGroups[] →
  options[]` with per-option `doublePortion: { priceDeltaCents } | null`, group-level
  `doubleMeat` (taco-only, stays `null` here), and per-option `doubleMeatAvailable`
  (taco-only, stays `false` here). A variant with no links → `modifierGroups: []`.
- **Schema** (migrations 0001/0002/0005/0006/0008): `menu_item(category, sort_order)`,
  `item_variant(base_price_cents, is_default, is_active)`, `modifier_group`,
  `modifier_option(price_delta_cents, sort_order, double_meat_available,
  double_portion_price_delta_cents)`, and the join `variant_modifier_group(min_select,
  max_select, sort_order, double_meat_price_delta_cents)`. The 0002 partial unique index
  enforces at most one active default per item; 0003 keeps runtime read-only.
- **Runner** `server/migrations/run_migrations.sh`: a hard-coded, ordered
  `MIGRATIONS=( … 0009_seed_burritos.sql )` array that validates the ledger as a literal
  prefix. A new seed file MUST be appended or it is invisible.

**Current migration head is `0009`; the next number is `0010`.** (Confirmed by listing
`server/migrations/*.sql` and the runner array.)

## 2. Data model — the Favorites seed (`0010_seed_favorites.sql`)

Additive seed only. Schema-qualified, `ON CONFLICT DO NOTHING`, a transaction *body*
(no BEGIN/COMMIT) the operator wraps atomically with the ledger INSERT — identical
conventions to 0004/0007/0009. Category slug `favorites`; `sort_order` = display order.

### 2a. Items + default variants (integer cents)

| item id | name | variant id | base_price_cents | sort |
|---|---|---|---|---|
| `shrimp-cocktail` | Shrimp Cocktail | `shrimp-cocktail-base` | 2299 | 1 |
| `fajitas` | Fajitas | `fajitas-base` | 1899 | 2 |
| `chimichanga` | Chimichanga | `chimichanga-base` | 1349 | 3 |
| `taquitos` | Taquitos | `taquitos-base` | 1049 | 4 |
| `quesadilla-deluxe` | Quesadilla Deluxe | `quesadilla-deluxe-base` | 1049 | 5 |
| `quesadilla-supreme` | Quesadilla Supreme | `quesadilla-supreme-base` | 1349 | 6 |
| `mexican-nachos` | Mexican Nachos | `mexican-nachos-base` | 1199 | 7 |
| `chicken-nachos` | Chicken Nachos | `chicken-nachos-base` | 1449 | 8 |
| `torta` | Torta | `torta-base` | 1199 | 9 |

### 2b. Modifier groups

Group ids are feature-scoped (Favorites-specific) because per-option deltas differ from
other features — an option row carries exactly one `price_delta_cents`, so groups are
not shared across features (same reasoning the Burritos Classic group used distinct ids
from Group A). Within Favorites, the two quesadillas **share** one add-on group because
their option set and deltas are identical.

| group id | purpose | used by | link min/max |
|---|---|---|---|
| `fajitas-protein` | required protein choice (steak/chicken/shrimp) | Fajitas | 1 / 1 |
| `chimichanga-protein` | required protein (shredded beef/chicken) | Chimichanga | 1 / 1 |
| `taquitos-protein` | required protein (shredded beef/chicken), no subs, no double | Taquitos | 1 / 1 |
| `torta-protein` | required protein (4 meats + grilled veggies) | Torta | 1 / 1 |
| `quesadilla-addon` | optional one add-on (meat/veggies/seafood) | Quesadilla Deluxe + Supreme | 0 / 1 |
| `nachos-addon` | optional one add-on (meat/veggies, NO seafood) | Mexican Nachos | 0 / 1 |
| `chicken-nachos-extra` | optional extra chicken | Chicken Nachos | 0 / 1 |
| `deluxe-tortilla` | required tortilla prep (zero cost) | Quesadilla Deluxe | 1 / 1 |

Shrimp Cocktail has **no** group (plain item → `modifierGroups: []`).

### 2c. Options (id, name, price_delta_cents, double_portion_price_delta_cents)

`double_portion_price_delta_cents` (DP): `299` = meat second portion, `349` = seafood
second portion, `NULL` = not doubleable (grilled veggies, tortilla prep, Taquitos).
`double_meat_available` is `FALSE` for every Favorites option (taco-only field);
`double_meat_price_delta_cents` on every link is `NULL` (taco-only).

Fajitas `fajitas-protein` (required 1/1):

| option id | name | delta | DP |
|---|---|---|---|
| `fajitas-steak` | Steak | 0 | 299 |
| `fajitas-chicken` | Chicken | 0 | 299 |
| `fajitas-shrimp` | Shrimp | 350 | 349 |

Chimichanga `chimichanga-protein` (1/1): `chimichanga-shredded-beef` (0, DP 299),
`chimichanga-shredded-chicken` (0, DP 299).

Taquitos `taquitos-protein` (1/1): `taquitos-shredded-beef` (0, DP NULL),
`taquitos-shredded-chicken` (0, DP NULL). No double portion, no substitutions (the
fixed two-option set *is* the "no substitutions" rule).

Torta `torta-protein` (1/1): `torta-steak` (0, 299), `torta-chicken` (0, 299),
`torta-shredded-beef` (0, 299), `torta-shredded-chicken` (0, 299),
`torta-grilled-veggies` (0, NULL).

Quesadilla `quesadilla-addon` (optional 0/1, shared by Deluxe + Supreme):

| option id | name | delta | DP |
|---|---|---|---|
| `quesadilla-steak` | Steak | 299 | 299 |
| `quesadilla-chicken` | Chicken | 299 | 299 |
| `quesadilla-shredded-beef` | Shredded Beef | 299 | 299 |
| `quesadilla-shredded-chicken` | Shredded Chicken | 299 | 299 |
| `quesadilla-grilled-veggies` | Extra Grilled Veggies | 250 | NULL |
| `quesadilla-grilled-fish` | Grilled Fish | 349 | 349 |
| `quesadilla-grilled-shrimp` | Grilled Shrimp | 349 | 349 |

**Veggie option label — shared across both quesadillas.** Because this one group is
shared by Deluxe and Supreme, its veggie option name must read correctly on both. The
chosen label is **"Extra Grilled Veggies"**: on Supreme it is literally an *extra*
portion on top of the veggies already in the base; on Deluxe (no veggies in the base)
it reads as adding a portion of grilled veggies. The label never implies the veggies
are included on Deluxe, and never implies Supreme's included veggies are optional. The
+250 price and `NULL` double-portion are identical on both items, which is why one
shared option is correct. (If the restaurant later wants item-specific wording, the
alternative is two separate add-on groups — not needed for the confirmed pricing.)

Mexican Nachos `nachos-addon` (optional 0/1, NO seafood): `nachos-steak` (299, 299),
`nachos-chicken` (299, 299), `nachos-shredded-beef` (299, 299),
`nachos-shredded-chicken` (299, 299), `nachos-grilled-veggies` — label **"Add Grilled
Veggies"** (250, NULL). (Mexican Nachos has no veggies in its base, so "Add"; it does
not share Supreme's "extra" nuance and is a separate group anyway.)

Chicken Nachos `chicken-nachos-extra` (optional 0/1): `chicken-nachos-extra-chicken`
(299, DP NULL — "extra chicken" is the add; doubling it again is not offered).

Quesadilla Deluxe `deluxe-tortilla` (required 1/1, zero cost):
`deluxe-tortilla-flour` (0, NULL), `deluxe-tortilla-two-corn` (0, NULL).

### 2d. Variant ↔ group links (selection limits + group order)

- `fajitas-base` → `fajitas-protein` (1/1, sort 1).
- `chimichanga-base` → `chimichanga-protein` (1/1, sort 1).
- `taquitos-base` → `taquitos-protein` (1/1, sort 1).
- `torta-base` → `torta-protein` (1/1, sort 1).
- `quesadilla-deluxe-base` → `deluxe-tortilla` (1/1, sort 1), `quesadilla-addon`
  (0/1, sort 2).
- `quesadilla-supreme-base` → `quesadilla-addon` (0/1, sort 1).
- `mexican-nachos-base` → `nachos-addon` (0/1, sort 1).
- `chicken-nachos-base` → `chicken-nachos-extra` (0/1, sort 1).
- `shrimp-cocktail-base` → (no links).

Every link sets `double_meat_price_delta_cents = NULL`.

### 2e. How the confirmed rules fall out of this model

- **Required choose-one, no mixing** (Fajitas/Chimichanga/Taquitos/Torta): `min 1 /
  max 1`. The customer must pick exactly one; the UI starts unselected.
- **Optional, choose at most one** (quesadillas/nachos/chicken-nachos): `min 0 /
  max 1`. "No add-on" is the empty selection; **veggies cannot combine with a protein**
  because only one option in the group may be chosen.
- **Supreme keeps its included veggies**: the included veggies are part of the base item
  (not an option), so no option can remove them; `quesadilla-grilled-veggies`
  ("Extra Grilled Veggies", +250) is an *extra* portion, orthogonal to the included
  ones. On Deluxe the same option adds a first portion of veggies; the shared label
  reads correctly for both (see §2c). Choosing a meat on Supreme likewise leaves the
  included veggies in place — no option toggles the base contents.
- **Shrimp as +350, double shrimp +349**: `fajitas-shrimp` delta 350 (2249 − 1899), DP
  349. Shrimp is one option in the single choice group, so it is instead-of steak/
  chicken — a single default variant, no multi-variant query change.
- **Grilled veggies never doubled**: DP `NULL` on every grilled-veggies option.
- **Taquitos no double**: both options DP `NULL`.

## 3. API contract (what the seed produces)

Unchanged contract shape; `GET /api/menu/categories/favorites` → `{ "category":
"favorites", "items": [ MenuItem… ] }`. `doubleMeat` is `null` and
`doubleMeatAvailable` is `false` throughout (taco-only fields); Favorites uses
per-option `doublePortion`. Examples (confirmed values):

**A — Fajitas (required protein; shrimp +350; per-option double):**
```jsonc
{
  "id": "fajitas", "name": "Fajitas", "variantId": "fajitas-base", "basePriceCents": 1899,
  "modifierGroups": [
    { "id": "fajitas-protein", "label": "Choose one", "minSelect": 1, "maxSelect": 1, "doubleMeat": null,
      "options": [
        { "id": "fajitas-steak",   "name": "Steak",   "priceDeltaCents": 0,   "doubleMeatAvailable": false, "doublePortion": { "priceDeltaCents": 299 } },
        { "id": "fajitas-chicken", "name": "Chicken", "priceDeltaCents": 0,   "doubleMeatAvailable": false, "doublePortion": { "priceDeltaCents": 299 } },
        { "id": "fajitas-shrimp",  "name": "Shrimp",  "priceDeltaCents": 350, "doubleMeatAvailable": false, "doublePortion": { "priceDeltaCents": 349 } }
      ] }
  ]
}
```

**B — Quesadilla Deluxe (zero-cost tortilla prep + optional one add-on):**
```jsonc
{
  "id": "quesadilla-deluxe", "name": "Quesadilla Deluxe", "variantId": "quesadilla-deluxe-base", "basePriceCents": 1049,
  "modifierGroups": [
    { "id": "deluxe-tortilla", "label": "Choose a tortilla", "minSelect": 1, "maxSelect": 1, "doubleMeat": null,
      "options": [
        { "id": "deluxe-tortilla-flour",    "name": "One flour tortilla", "priceDeltaCents": 0, "doubleMeatAvailable": false, "doublePortion": null },
        { "id": "deluxe-tortilla-two-corn", "name": "Two corn tortillas", "priceDeltaCents": 0, "doubleMeatAvailable": false, "doublePortion": null }
      ] },
    { "id": "quesadilla-addon", "label": "Add one (optional)", "minSelect": 0, "maxSelect": 1, "doubleMeat": null,
      "options": [
        { "id": "quesadilla-steak",           "name": "Steak",           "priceDeltaCents": 299, "doubleMeatAvailable": false, "doublePortion": { "priceDeltaCents": 299 } },
        { "id": "quesadilla-grilled-veggies", "name": "Extra Grilled Veggies", "priceDeltaCents": 250, "doubleMeatAvailable": false, "doublePortion": null },
        { "id": "quesadilla-grilled-shrimp",  "name": "Grilled Shrimp",  "priceDeltaCents": 349, "doubleMeatAvailable": false, "doublePortion": { "priceDeltaCents": 349 } }
        /* …chicken, shredded beef, shredded chicken at 299/DP299; grilled fish at 349/DP349 */
      ] }
  ]
}
```

**C — Shrimp Cocktail (plain item):**
```jsonc
{ "id": "shrimp-cocktail", "name": "Shrimp Cocktail", "variantId": "shrimp-cocktail-base", "basePriceCents": 2299, "modifierGroups": [] }
```

Contract notes:
- **Additive only.** No new field; a client ignoring `doublePortion` still renders valid
  groups. Original Tacos and Burritos output is byte-unchanged.
- **Precedence (reused from Burritos handoff §3).** For a selected option: if its
  `doublePortion` is non-null, offer that double; else if `group.doubleMeat` is non-null
  and the option's `doubleMeatAvailable` is true, use the taco path; else no double.
  Favorites always takes the `doublePortion` branch (taco fields null/false here). Never
  charge both.

## 4. Backend touchpoints (Track B)

- **New:** `server/migrations/0010_seed_favorites.sql` (the seed above).
- **Edit:** `server/migrations/run_migrations.sh` — append `0010_seed_favorites.sql` to
  the `MIGRATIONS` array (header comment too). `server/migrations/README.md` — append
  0010 to the apply-order table.
- **No change** to `queries.ts`, `mapRows.ts`, `categoryRouter.ts`, or any schema column
  — all already support this feature. (If a reviewer finds a rule the current columns
  cannot express — none is expected — that would be a separate additive migration before
  the seed, never folded into 0010.)
- **New verification** (mirroring Feature 3): `server/migrations/preflight_0010_readonly.sql`,
  `server/migrations/verify_f4_favorites.sh` (isolated-DB fresh + upgrade), and
  `server/verify_f4_http.mjs` (injected HTTP). See §6.

## 5. Frontend generalization (Track F — teammate-owned; NOT in this backend scope)

> **Dependency: Favorites frontend integration depends on the generalized Burritos
> frontend components.** The Favorites category does not introduce its own card. It
> relies on the multi-group, per-option `doublePortion` card that the **Burritos**
> frontend work produces (owned by the teammate; in progress on `origin/Isaiah` /
> `.kiro/specs/burritos-catalog/frontend-handoff.md`). Concretely, Favorites Track F
> (tasks F1/F2) **must not start until** that generalized card, the category hook
> (`useCategory(slug)`), and the configured-price helper exist and are merged — because
> Favorites reuses them unchanged plus the two situations below. If the Burritos
> frontend is still single-group / taco-specific, Favorites cannot render correctly.
> The backend (Track B) has **no** such dependency: the API and seed are independent of
> the frontend and ship on their own.

The Favorites frontend reuses the same generalized card the Burritos work introduces
(multiple groups per item; per-option `doublePortion` control; optional "None" for 0/1
groups; required choose-one for 1/1). Favorites adds two rendering situations worth
calling out for the teammate:

- A **zero-cost required choice** (`deluxe-tortilla`): radios, no price change — the
  control is a selection, not an upcharge.
- An **optional add-on group that mixes categories** (meat / veggies / seafood) under
  one `max 1` control: selecting any one disables the others (mutual exclusion is the
  `max_select = 1` rule; no special-casing of veggies-vs-protein in the client).

No price or surcharge is hard-coded; all amounts come from the API in integer cents. A
dedicated Favorites frontend handoff doc is written when Track F starts; this backend
checkpoint does not implement or assume it.

## 6. Verification plan

Automated vs user-performed kept distinct; no shared DB mutation during planning or the
backend checkpoint (operator rollout is §7).

- **Pure mapper (automated):** extend `verify_d2_mapper.mjs` with Favorites-shaped rows
  — a multi-group item (tortilla prep + add-on), an optional group left unselected, a
  plain item (no groups), and per-option `doublePortion` present/null. Assert existing
  taco/burrito cases still pass (regression).
- **Injected HTTP (automated), new `server/verify_f4_http.mjs`:** drive the real route
  via the `createCategoryRouter(deps)` seam with canned Favorites rows (no DB, no TLS).
  Assert: `favorites` returns the nine items in order; Shrimp Cocktail has
  `modifierGroups: []`; Fajitas shrimp option delta 350 with `doublePortion 349`;
  quesadilla add-on is `min 0 / max 1` with the mixed option set; grilled veggies
  `doublePortion: null`. Keep distinct from DB-backed tests.
- **Isolated-DB (automated), new `server/migrations/verify_f4_favorites.sh`:** against
  throwaway local DBs only (never Supabase), mirror `verify_f3_burritos.sh` — fresh
  apply `0001`–`0010` and upgrade apply `0001`–`0009` then the runner adds `0010`.
  Assert nine items + base prices; all group/option/link ids, deltas, limits, and
  `double_portion` values from §2; and **Original Tacos + Burritos unchanged** on both
  paths. Clean up throwaway DBs + role.
- **Price examples (automated):** assert the exact totals from `requirements.md`
  §Confirmed price examples (2198 / 2249 / 2598 / 1648 / 1498 / 1647 / 1747 / 1947 /
  1797 / 1748 / 2299) through the mapper/price logic.
- **Regression (automated):** re-run `verify_d2_mapper.mjs`, `verify_f2_http.mjs`,
  `verify_f3_http.mjs`, `verify_f3_burritos.sh` — all must still pass, proving Favorites
  did not alter Tacos or Burritos.
- **Read-only preflight (operator, pre-rollout), new
  `server/migrations/preflight_0010_readonly.sql`:** ledger = `0001`–`0009`; Favorites
  ids absent (collision check for all item/variant/group/option/link ids); Original
  Tacos + Burritos baselines intact. Run with the verified-TLS session-pooler operator
  connection and a hidden password prompt (same pattern as `preflight_0008_0009`).
- **Live + browser (user-performed, after rollout):** Favorites renders; a required
  protein must be chosen; the optional add-on allows exactly one or none; double
  controls appear only where `doublePortion` is non-null; totals match the examples.

## 7. Operator rollout (later; NOT executed in planning or the backend checkpoint)

0010 is a **seed only** (no new column), so there is **no schema-before-code hazard**:
the running backend already selects every column 0010 touches. Order:

1. **Preflight** `preflight_0010_readonly.sql` (read-only) → confirm ledger `0001`–`0009`
   and no Favorites id collisions.
2. **Dry-run** `run_migrations.sh --dry-run` → expect SKIP `0001`–`0009`, APPLY `0010`.
3. **Apply** `run_migrations.sh` → applies `0010` atomically with its ledger INSERT.
4. No backend redeploy is required for schema reasons; restart only if needed to pick up
   the newly seeded category in caches (the query is per-request, so typically none).

If any preflight/dry-run expectation differs, STOP and investigate — do not apply, drop,
or overwrite.

## 8. Explicitly out of scope

Other categories; cart/checkout/pricing-submission/orders/payments; admin editing;
modifier archival; any runtime write path; any Favorites rule not restaurant-confirmed;
and (for this backend plan) the Track F frontend implementation, which the teammate
owns. No application code, database command, commit, push, merge, or deploy is part of
this planning step.

## Next step

`tasks.md` (same folder) sequences the work with backend (Track B), frontend (Track F),
and operator-rollout (Track R) ownership separated, implementation tasks unchecked.
