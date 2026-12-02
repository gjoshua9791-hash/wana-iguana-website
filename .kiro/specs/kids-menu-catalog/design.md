# Design — Feature 5: Database-back the Kids Menu category

## Status

**Draft for team review — PLANNING.** Implements the confirmed rules in
`requirements.md` (same folder). Builds on Features 1–4 and reuses their shipped backend
verbatim. No new schema column; the one new migration is a seed
(`0011_seed_kids_menu.sql`). This document covers data modeling, the API contract the
data produces, backend touchpoints, verification (incl. the confirmed price checks and
existing-category regression), and operator rollout. Frontend is the teammate's, scoped
separately (§5).

## 1. What already exists (inspected, reused as-is)

Verified against the current `server/` tree — none of this changes for Kids Menu:

- **Route** `server/src/menu/categoryRouter.ts`: `GET /api/menu/categories/:categoryId`
  is category-generic. `kids-menu` needs no route change; it returns `{ category, items
  }`, omits items with no active default variant, and 200s an empty category as
  `items: []`.
- **Query** `server/src/menu/queries.ts`: `DEFAULT_VARIANT_SQL` resolves the single
  active default variant and LEFT JOINs its groups/options (selecting
  `double_meat_available`, `double_meat_price_delta_cents`,
  `double_portion_price_delta_cents`), ordered by `vmg.sort_order, mo.sort_order`.
  Supports multiple groups per item.
- **Mapper** `server/src/menu/mapRows.ts`: emits `MenuItem → modifierGroups[] →
  options[]` with per-group `minSelect`/`maxSelect`/`doubleMeat` and per-option
  `priceDeltaCents`/`doubleMeatAvailable`/`doublePortion`. A variant with no links →
  `modifierGroups: []`.
- **Schema** (0001/0002/0005/0006/0008): `menu_item(category, sort_order)`,
  `item_variant(base_price_cents, is_default, is_active)`, `modifier_group`,
  `modifier_option(price_delta_cents, sort_order, double_meat_available,
  double_portion_price_delta_cents)`, join `variant_modifier_group(min_select,
  max_select, sort_order, double_meat_price_delta_cents)`.
- **Runner** `server/migrations/run_migrations.sh`: hard-coded ordered `MIGRATIONS=( …
  0010_seed_favorites.sql )`; validates the ledger as a literal prefix. A new seed MUST
  be appended.

**Current migration head is `0010`; the next number is `0011`.** (Confirmed by listing
`server/migrations/*.sql` and the runner array.)

## 2. Data model — the Kids Menu seed (`0011_seed_kids_menu.sql`)

Additive seed only. Schema-qualified, `ON CONFLICT DO NOTHING`, a transaction *body* (no
BEGIN/COMMIT) the operator wraps atomically with the ledger INSERT — identical
conventions to 0004/0007/0009/0010. Category slug `kids-menu`; `sort_order` = display
order. Every group link sets `double_meat_price_delta_cents = NULL`; every option sets
`double_meat_available = FALSE` and `double_portion_price_delta_cents = NULL` (no
seafood, grilled veggies, or doubling anywhere in Kids).

### 2a. Items + default variants (integer cents)

| item id | name | variant id | base_price_cents | sort |
|---|---|---|---|---|
| `kids-mini-taco` | #1 Mini Taco | `kids-mini-taco-base` | 999 | 1 |
| `kids-two-taquitos` | #2 Two Taquitos | `kids-two-taquitos-base` | 999 | 2 |
| `kids-mini-quesadilla` | #3 Mini Cheese Quesadilla | `kids-mini-quesadilla-base` | 999 | 3 |
| `kids-bean-cheese-burrito` | #4 Bean and Cheese Burrito | `kids-bean-cheese-burrito-base` | 999 | 4 |

(The "#1…#4" numbering is kept in the display `name` per the inventory; the slug is
descriptive. Included rice/beans/soda are represented through the side and drink groups
below, not as always-on text.)

### 2b. Modifier groups

Group ids are feature-scoped (`kids-*`). **Shared** groups (identical option set + price
across items) are linked to multiple variants; per-item groups differ in option set.

| group id | purpose | shared? | link min/max |
|---|---|---|---|
| `kids-side` | required side choice (rice+beans / double rice / double beans / fries) | shared by all 4 | 1 / 1 |
| `kids-drink` | required included-drink choice (12 drinks + No Drink) | shared by all 4 | 1 / 1 |
| `kids-mini-taco-protein` | #1 required protein (4 meats) | #1 only | 1 / 1 |
| `kids-taquitos-choice` | #2 required taquito filling (both beef / both chicken / one of each) | #2 only | 1 / 1 |
| `kids-quesadilla-tortilla` | #3 required tortilla (flour / corn, free) | #3 only | 1 / 1 |
| `kids-meat-addon` | optional added meat (+199, 4 meats) | shared by #3 + #4 | 0 / 1 |

### 2c. Options (id, name, price_delta_cents)

`kids-side` (required 1/1): `kids-side-rice-beans` "Rice and beans" 0,
`kids-side-double-rice` "Double rice" 0, `kids-side-double-beans` "Double beans" 0,
`kids-side-fries` "Fries (instead of rice & beans)" **99**. (Fries is one option in the
choose-one group, so selecting it inherently replaces rice+beans.)

`kids-drink` (required 1/1), every option **0**:
`kids-drink-pepsi` "Pepsi", `kids-drink-pepsi-zero` "Pepsi Zero Sugar",
`kids-drink-dr-pepper` "Dr Pepper", `kids-drink-crush-orange` "Crush Orange",
`kids-drink-starry` "Starry", `kids-drink-pink-lemonade` "Pink Lemonade",
`kids-drink-raspberry-tea` "Raspberry Iced Tea",
`kids-drink-unsweetened-tea` "Unsweetened Iced Tea", `kids-drink-horchata` "Horchata",
`kids-drink-jamaica` "Jamaica", `kids-drink-orange-bang` "Orange Bang",
`kids-drink-cup-water` "Cup Water", `kids-drink-none` "No Drink".
(13 options; **no** Bottled Water, Gatorade, or Jarritos.)

`kids-mini-taco-protein` (required 1/1), every option **0**: `kids-taco-steak` "Steak",
`kids-taco-chicken` "Chicken", `kids-taco-shredded-beef` "Shredded Beef",
`kids-taco-shredded-chicken` "Shredded Chicken".

`kids-taquitos-choice` (required 1/1), every option **0**:
`kids-taquitos-both-beef` "Both shredded beef",
`kids-taquitos-both-chicken` "Both shredded chicken",
`kids-taquitos-one-each` "One of each".

`kids-quesadilla-tortilla` (required 1/1), every option **0**:
`kids-quesadilla-flour` "Flour tortilla", `kids-quesadilla-corn` "Corn tortilla".

`kids-meat-addon` (optional 0/1), every option **199**: `kids-addon-steak` "Steak",
`kids-addon-chicken` "Chicken", `kids-addon-shredded-beef` "Shredded Beef",
`kids-addon-shredded-chicken` "Shredded Chicken".

### 2d. Variant ↔ group links (limits + group order)

Every link sets `double_meat_price_delta_cents = NULL`. Group `sort_order` sets display
order within the item.

- `kids-mini-taco-base` → `kids-mini-taco-protein` (1/1, sort 1), `kids-side` (1/1,
  sort 2), `kids-drink` (1/1, sort 3).
- `kids-two-taquitos-base` → `kids-taquitos-choice` (1/1, sort 1), `kids-side` (1/1,
  sort 2), `kids-drink` (1/1, sort 3).
- `kids-mini-quesadilla-base` → `kids-quesadilla-tortilla` (1/1, sort 1),
  `kids-meat-addon` (0/1, sort 2), `kids-side` (1/1, sort 3), `kids-drink` (1/1, sort 4).
- `kids-bean-cheese-burrito-base` → `kids-meat-addon` (0/1, sort 1), `kids-side` (1/1,
  sort 2), `kids-drink` (1/1, sort 3).

### 2e. How the confirmed rules fall out of this model

- **999 base, independent of choices**: base_price_cents 999; side/drink/protein options
  are 0, so only fries (+99) and added meat (+199) change the total.
- **Fries replace both rice and beans**: fries is one option in the single `kids-side`
  choose-one group; choosing it excludes the rice+beans options automatically.
- **No Drink keeps the price unchanged**: `kids-drink-none` is a real 0-delta option in a
  required group, so the customer explicitly picks it and the total is unaffected.
- **Required vs optional**: side, drink, and the per-item protein/tortilla groups are
  `min 1 / max 1`; the added-meat group is `min 0 / max 1` (none allowed).
- **Independence**: sides, drink, tortilla, and protein/add-on are distinct groups, each
  independently selected; the mapper emits them in `sort_order`.
- **No seafood / grilled veggies / doubling**: none seeded; `double_*` stay NULL/false.

## 3. API contract (what the seed produces)

Unchanged contract shape; `GET /api/menu/categories/kids-menu` → `{ "category":
"kids-menu", "items": [ MenuItem… ] }`. `doubleMeat` is `null` and
`doubleMeatAvailable`/`doublePortion` are `false`/`null` throughout. Example (Mini Cheese
Quesadilla — tortilla + optional add-on + side + drink):

```jsonc
{
  "id": "kids-mini-quesadilla", "name": "#3 Mini Cheese Quesadilla",
  "variantId": "kids-mini-quesadilla-base", "basePriceCents": 999,
  "modifierGroups": [
    { "id": "kids-quesadilla-tortilla", "label": "Choose a tortilla", "minSelect": 1, "maxSelect": 1, "doubleMeat": null,
      "options": [
        { "id": "kids-quesadilla-flour", "name": "Flour tortilla", "priceDeltaCents": 0, "doubleMeatAvailable": false, "doublePortion": null },
        { "id": "kids-quesadilla-corn",  "name": "Corn tortilla",  "priceDeltaCents": 0, "doubleMeatAvailable": false, "doublePortion": null }
      ] },
    { "id": "kids-meat-addon", "label": "Add a meat? (optional)", "minSelect": 0, "maxSelect": 1, "doubleMeat": null,
      "options": [
        { "id": "kids-addon-steak",   "name": "Steak",   "priceDeltaCents": 199, "doubleMeatAvailable": false, "doublePortion": null }
        /* …chicken, shredded beef, shredded chicken, each 199 */
      ] },
    { "id": "kids-side", "label": "Choose a side", "minSelect": 1, "maxSelect": 1, "doubleMeat": null,
      "options": [
        { "id": "kids-side-rice-beans",   "name": "Rice and beans",                "priceDeltaCents": 0,  "doubleMeatAvailable": false, "doublePortion": null },
        { "id": "kids-side-double-rice",  "name": "Double rice",                   "priceDeltaCents": 0,  "doubleMeatAvailable": false, "doublePortion": null },
        { "id": "kids-side-double-beans", "name": "Double beans",                  "priceDeltaCents": 0,  "doubleMeatAvailable": false, "doublePortion": null },
        { "id": "kids-side-fries",        "name": "Fries (instead of rice & beans)","priceDeltaCents": 99, "doubleMeatAvailable": false, "doublePortion": null }
      ] },
    { "id": "kids-drink", "label": "Choose a drink", "minSelect": 1, "maxSelect": 1, "doubleMeat": null,
      "options": [
        { "id": "kids-drink-pepsi", "name": "Pepsi", "priceDeltaCents": 0, "doubleMeatAvailable": false, "doublePortion": null },
        { "id": "kids-drink-none",  "name": "No Drink", "priceDeltaCents": 0, "doubleMeatAvailable": false, "doublePortion": null }
        /* …the other 11 drinks, each 0 */
      ] }
  ]
}
```

(#1 Mini Taco and #2 Two Taquitos are the same shape with their single required protein
group + side + drink and no add-on; #4 Bean & Cheese Burrito has the optional add-on +
side + drink and no tortilla group.)

Contract notes:
- **Additive only.** No new field; `doubleMeat`/`doubleMeatAvailable`/`doublePortion`
  are null/false. Original Tacos, Burritos, and Favorites output is byte-unchanged.
- A required group (`minSelect 1`) must be satisfied before the item is a complete
  configuration; "No Drink" satisfies the drink group at 0.

## 4. Backend touchpoints (Track B)

- **New:** `server/migrations/0011_seed_kids_menu.sql` (the seed above).
- **Edit:** `server/migrations/run_migrations.sh` — append `0011_seed_kids_menu.sql` to
  the `MIGRATIONS` array (header comment too). `server/migrations/README.md` — append
  0011 to the apply-order table.
- **No change** to `queries.ts`, `mapRows.ts`, `categoryRouter.ts`, or any schema column
  — all already support this feature.
- **New verification** (mirroring Feature 4): `server/migrations/preflight_0011_readonly.sql`,
  `server/migrations/verify_f5_kids.sh` (isolated private-cluster fresh + upgrade), and
  `server/verify_f5_http.mjs` (injected HTTP). See §6.

## 5. Frontend generalization (Track F — teammate-owned; NOT in this backend scope)

> **Dependency: the Kids Menu frontend reuses the generalized components being developed
> for Burritos/Favorites** — the multi-group card, the `useCategory(slug)` hook, and the
> configured-price helper (teammate-owned). Kids Track F must not start until those
> exist and are merged. The backend (Track B) has no such dependency and ships on its
> own.

Kids adds no new rendering primitive beyond what Burritos/Favorites already need:
multiple required choose-one groups per item (protein/tortilla + side + drink), one
optional add-on group (#3/#4) with a "None" state, and all prices read from the API. One
Kids-specific nuance for the teammate: an item has **several** required groups (e.g. Mini
Taco = protein + side + drink), so "complete configuration" means every `minSelect ≥ 1`
group has a selection. No price or surcharge is hard-coded.

## 6. Verification plan

Automated vs user-performed kept distinct; no shared DB mutation during planning or the
backend checkpoint (operator rollout is §7).

- **Pure mapper (automated):** extend `verify_d2_mapper.mjs` with Kids-shaped rows — an
  item with four groups (protein + add-on + side + drink), the optional add-on left
  unselected, fries (+99) vs rice+beans (0), and "No Drink" (0). Assert existing
  taco/burrito/favorites cases still pass (regression).
- **Injected HTTP (automated), new `server/verify_f5_http.mjs`:** drive the real route
  via `createCategoryRouter(deps)` with canned Kids rows (no DB, no TLS). Assert: the
  four items in order; Mini Taco required protein group; shared `kids-side` (fries 99,
  rest 0) and `kids-drink` (13 options incl. `kids-drink-none`, all 0); `kids-meat-addon`
  is `min 0 / max 1` at 199 on #3/#4 only; #1/#2 have no add-on group.
- **Isolated-cluster (automated), new `server/migrations/verify_f5_kids.sh`:** reuse the
  Feature-4 private-disposable-cluster harness pattern (own initdb'd PGDATA on a unique
  loopback port; never Supabase, never the retained cluster; fail-safe teardown).
  Fresh apply `0001`–`0011` and upgrade apply `0001`–`0010` then runner adds `0011`.
  Assert four items + 999 base; every group/option/link id, delta, and limit from §2;
  and **Original Tacos + Burritos + Favorites unchanged** on both paths (full
  before/after row-to-JSON snapshots of items, variants, groups, options, links).
- **Price checks (automated):** assert the exact totals — **999** base; **1098** with
  fries; **1198** with added meat; **1297** with added meat + fries — plus "No Drink and
  any drink both leave the total unchanged" and "double rice / double beans = 0".
- **Regression (automated):** re-run `verify_d2_mapper.mjs`, `verify_f2_http.mjs`,
  `verify_f3_http.mjs`, `verify_f4_http.mjs`, and the Feature-3/4 isolated harnesses —
  all must still pass, proving Kids did not alter the other categories.
- **Read-only preflight (operator, pre-rollout), new
  `server/migrations/preflight_0011_readonly.sql`:** ledger = `0001`–`0010`; all Kids
  ids absent (collision check for every item/variant/group/option/link id); Original
  Tacos / Burritos / Favorites baselines intact. Verified-TLS session-pooler operator
  connection + hidden password prompt, same pattern as `preflight_0010_readonly.sql`.
- **Live + browser (user-performed, after rollout):** Kids renders; each required group
  must be chosen; the optional add-on allows one or none; fries/added-meat totals match
  the examples; "No Drink" leaves the price unchanged.

## 7. Operator rollout (later; NOT executed in planning or the backend checkpoint)

0011 is a **seed only** (no new column), so there is **no schema-before-code hazard**:
the running backend already selects every column 0011 touches. Order:

1. **Preflight** `preflight_0011_readonly.sql` (read-only) → confirm ledger `0001`–`0010`
   and no Kids id collisions, with Tacos/Burritos/Favorites baselines intact.
2. **Dry-run** `run_migrations.sh --dry-run` → expect SKIP `0001`–`0010`, APPLY `0011`.
3. **Apply** `run_migrations.sh` → applies `0011` atomically with its ledger INSERT.
4. No backend redeploy is required for schema reasons.

If any preflight/dry-run expectation differs, STOP and investigate — do not apply, drop,
or overwrite.

## 8. Explicitly out of scope

Other categories; cart/checkout/pricing-submission/orders/payments; admin editing;
modifier archival; any runtime write path; any Kids rule not restaurant-confirmed; and
(for this backend plan) the Track F frontend implementation, which the teammate owns. No
application code, database command, commit, push, merge, or deploy is part of this
planning step.

## Next step

`tasks.md` (same folder) sequences the work with backend (Track B), teammate frontend
(Track F), and operator-rollout (Track R) ownership separated, implementation tasks
unchecked.
