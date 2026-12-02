# Requirements — Feature 5: Database-back the Kids Menu category

## Status

**Draft for team review — PLANNING.** Builds on the completed Feature 1 (Taco Suave),
Feature 2 (Original Tacos), Feature 3 (Burritos), and Feature 4 (Favorites). It would
reuse the existing category API, the five-table catalog schema, the read-only
verified-TLS access, and the in-place React menu rendering, extending them to the
**Kids Menu** category.

> **All Kids Menu rules are now RESTAURANT-CONFIRMED** (see
> [§ Confirmed rules](#confirmed-rules)). There are no open questions; the feature is
> ready to design and seed. Confirmed values came from the restaurant, not the website
> text. **No adult taco, burrito, or Favorites pricing/rule was auto-carried** — the
> kids add-on is +199 (not the Favorites +299), there is **no** seafood, grilled
> veggies, or double/extra portion on any kids item, and the 999 base is a single
> confirmed number, not derived from any adult item. The verbatim descriptions in the
> inventory remain reference text; the confirmed rules win where wording differs.

## Summary

Serve the **Kids Menu** category from PostgreSQL through the **existing** category
endpoint (`GET /api/menu/categories/:categoryId`, called with `kids-menu`) and render
it in place with the existing reusable menu card. As with Favorites, the backend
route/query/mapper are already generic and support multiple modifier groups per item;
the main new backend work (after confirmation) would be a seed migration. Frontend work
is owned separately by the teammate and is out of scope here.

A hard-coded server response does not satisfy the feature; data must come from database
rows (same rule as Features 1–4).

## The Kids Menu items (reference inventory)

Source: `src/data/menu.js`, category **"Kids Menu"**, with the category-level note
**"Includes sides of rice, beans, and a soda"**. Four items, in display order. **"Base
price"** is now **restaurant-confirmed** (999 cents each). **"Proposed stable id"** is a
suggested immutable slug following the existing convention (lowercase, hyphenated,
unique across the catalog). Ids are proposals for review — none is seeded yet.
Descriptions are verbatim website reference text.

| # | Name | Base price (confirmed) | cents | Proposed stable id | Description (verbatim from menu.js) |
|---|------|------------------------|-------|--------------------|-------------------------------------|
| 1 | #1 Mini Taco | $9.99 | 999 | `kids-mini-taco` | Choice of steak or chicken. Taco comes with lettuce, cheese, and pico de gallo. |
| 2 | #2 Two Taquitos | $9.99 | 999 | `kids-two-taquitos` | Choice of shredded beef or shredded chicken. |
| 3 | #3 Mini Cheese Quesadilla | $9.99 | 999 | `kids-mini-quesadilla` | Chicken or steak add on is $1.99. |
| 4 | #4 Bean and Cheese Burrito | $9.99 | 999 | `kids-bean-cheese-burrito` | Chicken or steak add on is $1.99. |

Id notes: proposed default-variant ids would follow the existing `<item-id>-base`
pattern (e.g. `kids-mini-taco-base`). The menu numbers (#1–#4) are display ornament; the
slug keeps a descriptive name rather than the number so a future reorder doesn't make a
slug misleading — confirm whether the restaurant wants the "#1/#2" numbering preserved
in the display `name`. None of these slugs currently collide with seeded
`original-tacos`, `burritos`, or `favorites` ids (a read-only collision preflight would
run before any apply, as for Features 3–4).

## Confirmed rules

Restaurant-confirmed. All money is integer cents. These rules — not the website wording
— are authoritative. Sides, drink, tortilla choice, and protein selection are modeled as
**independent** modifier groups; all prices come from database rows.

### Shared rules (all four meals)

- **Base price: 999** for every meal (independent of which protein / side / drink is
  chosen; the only upcharges are fries +99 and the optional added meat +199).
- **Required side choice** — one `min 1 / max 1` group, options:
  - Rice and beans — **0**
  - Double rice — **0**
  - Double beans — **0**
  - Fries — **+99**, and fries **replace BOTH rice and beans** (it is one option in the
    single choose-one side group, so picking fries inherently excludes rice+beans).
- **Required drink choice** — one `min 1 / max 1` group, **all options 0**:
  Pepsi, Pepsi Zero Sugar, Dr Pepper, Crush Orange, Starry, Pink Lemonade, Raspberry
  Iced Tea, Unsweetened Iced Tea, Horchata, Jamaica, Orange Bang, Cup Water, and
  **No Drink**. "No Drink" leaves the meal price unchanged (it is a 0-delta option, not
  the absence of a selection — the group stays required so the customer explicitly
  picks it). **No bottled water, Gatorade, or Jarritos** in the included drink choices.
- **No grilled veggies, no seafood, and no double/extra protein** on any kids item.
- The included rice/beans are represented *through the side group* (the default "Rice and
  beans" option), not as separate always-on text; `lettuce, cheese, pico de gallo` etc.
  remain descriptive `description` text, not options.

### Per-item protein rules

- **#1 Mini Taco** — **required** protein choice (`min 1 / max 1`), all **0**: steak,
  chicken, shredded beef, shredded chicken. (Confirmed as the four-option set, all free.)
- **#2 Two Taquitos** — **required** choice (`min 1 / max 1`), all **0**: both shredded
  beef, both shredded chicken, or one of each (a three-option "which two taquitos" group).
- **#3 Mini Cheese Quesadilla** — **required** tortilla choice (`min 1 / max 1`), **0**:
  flour or corn (the tortilla choice is **free** — confirmed). **Plus** an **optional**
  added-meat group (`min 0 / max 1`): steak / chicken / shredded beef / shredded chicken,
  each **+199**; the customer may select **none**.
- **#4 Bean and Cheese Burrito** — **optional** added-meat group (`min 0 / max 1`):
  steak / chicken / shredded beef / shredded chicken, each **+199**; may select none.
  (No tortilla choice on #4.)

Optional added-meat group — exactly the four meats, each **+199**, none is a valid state
(`min 0`). No seafood, no grilled veggies, no doubling.

## Confirmed price examples (integer cents)

Computed from DB data (base + side delta + drink delta (0) + optional added-meat delta);
the frontend hard-codes none. These are the exact price-check fixtures for design/tasks.

| Selection | Computation | Total |
|-----------|-------------|-------|
| Base (rice+beans or double rice/beans, any drink, no added meat) | 999 + 0 + 0 | **999** |
| With fries | 999 + 99 | **1098** |
| With added meat (rice+beans side) | 999 + 199 | **1198** |
| With added meat **and** fries | 999 + 199 + 99 | **1297** |

Notes: the drink choice never changes the price (every drink option incl. "No Drink" is
0). "Double rice" / "Double beans" are 0, same as "Rice and beans" — only fries (+99)
changes the side cost. Added meat applies only to #3/#4 (the items with the optional
group); #1/#2 have no added-meat group, so their only non-base price is fries.

## Reuse analysis

Grounded in the current schema (`0001` tables + `0005` category/sort_order + `0006`
double-meat columns + `0008` double_portion column) and the already-generic category
API (`GET /api/menu/categories/:categoryId`, the default-variant query, and the mapper
that emits `modifierGroups[] → options[]` with `doubleMeat`/`doubleMeatAvailable`/
`doublePortion`). **No schema change is needed** — every confirmed Kids shape maps onto
existing structures:

- **Required side group** (all four items): a `modifier_group` linked `min_select = 1,
  max_select = 1`; options rice+beans / double rice / double beans at `price_delta_cents
  = 0` and fries at `price_delta_cents = 99`. "Fries replace both rice and beans" falls
  out of `max_select = 1` (one side option is chosen) — no special schema needed; the
  included rice/beans is just the default-equivalent option.
- **Required drink group** (all four items): a `modifier_group` linked `min_select = 1,
  max_select = 1`; 13 options (12 drinks + "No Drink"), every `price_delta_cents = 0`.
  Same choose-one shape as a protein group; a non-protein group. "No Drink" is a real
  0-delta option so the required group is always satisfiable without changing the price.
- **Required protein choice** (#1, #2): a `modifier_group` linked `min_select = 1,
  max_select = 1`, options at `price_delta_cents = 0`. Exactly the Tacos / Burrito
  Group-A / Favorites protein-choice shape. #2's "both beef / both chicken / one of
  each" is simply a three-option choose-one group.
- **Required tortilla choice** (#3 only): a `modifier_group` linked `min_select = 1,
  max_select = 1`, flour/corn at `price_delta_cents = 0` (free). Same zero-cost
  choose-one shape as the Favorites `deluxe-tortilla` prep group.
- **Optional added-meat group** (#3, #4): a `modifier_group` linked `min_select = 0,
  max_select = 1` with four meat options each at `price_delta_cents = 199` (kids price,
  NOT the Favorites 299). "None" is the empty selection. Same optional-add shape as the
  Favorites quesadilla/nachos add-ons.
- **Independent groups**: sides, drink, tortilla, and protein/add-on are separate
  `modifier_group`s linked to each item's default variant with distinct `sort_order`s;
  the mapper already emits multiple groups per item in order. Selections are independent
  (one side, one drink, plus the item's protein/tortilla/add-on).
- **`double_meat` / `double_portion`**: stay `null` / `false` throughout for kids — no
  seafood, no grilled veggies, no double/extra protein. The 0006/0008 columns exist but
  are not populated for Kids.
- **Category route / query / mapper**: unchanged. `kids-menu` is just another
  `:categoryId`; multi-group items are already supported.

**No new column, no multi-select, no cap** — every confirmed rule is expressed by
existing `min_select` / `max_select` + per-option `price_delta_cents`. A shared side
group and a shared drink group can be reused across all four items (identical option sets
and prices); the protein/tortilla/add-on groups are per-item (or per-pair) because their
option sets differ. Final group-sharing decisions are made in `design.md`.

## Proposed small implementation scope (AFTER confirmation)

Deliberately minimal and additive, mirroring the Favorites backend split. All rules are
confirmed, so the full seed can be designed now.

1. **Seed migration `0011_seed_kids_menu.sql`** (the next number after the current head
   `0010_seed_favorites.sql`): insert the four `menu_item` rows (`category = 'kids-menu'`,
   `sort_order` by display order), one default `item_variant` each at 999, and the
   confirmed modifier groups/options/links — shared required side group (rice+beans /
   double rice / double beans at 0, fries +99), shared required drink group (12 drinks +
   No Drink, all 0), required protein choices (#1, #2), required tortilla choice (#3),
   and optional added-meat groups at +199 (#3, #4). Schema-qualified, `ON CONFLICT DO
   NOTHING`, transaction *body* (no BEGIN/COMMIT), consistent with 0004/0007/0009/0010.
2. **Runner list + README.** Append the new file to `run_migrations.sh`'s fixed
   `MIGRATIONS` array and to `server/migrations/README.md`'s apply-order table.
3. **No schema change** anticipated (per §Reuse analysis). If a new shape is confirmed,
   it is a separate additive migration proposed on its own, before the seed.
4. **Verification (reusing the Feature 3/4 harness pattern).** A read-only preflight
   (ledger baseline; id-collision checks for all Kids ids; Original Tacos / Burritos /
   Favorites baselines unchanged), an isolated private-cluster fresh+upgrade check, and an
   injected HTTP test of `GET /api/menu/categories/kids-menu`. No shared DB mutation
   during planning.
5. **Rollout (operator, later).** Dry-run → apply the seed. Seed-only (no new column) →
   no schema-before-code hazard. Documented in design §rollout when that doc is written.

### Explicitly out of scope for this planning doc

- Any `src/` change and the teammate's frontend work — untouched by this document.
- Writing the seed, running any local or shared database command, applying migrations,
  committing, pushing, merging, or deploying.
- Other categories (Combinations, Health Mex, Breakfasts, Specials, Sides, Drinks,
  Beer) — each is its own future feature. (The Kids drink options are a confirmed,
  kids-specific subset; this is not a commitment to build the standalone Drinks
  category.)

## Next step

All rules are confirmed. `design.md` and `tasks.md` in this folder (drafted alongside
this revision) carry the design and task breakdown, following the Favorites spec
structure (Kiro-compatible headings, numbered tasks, a top-level `waves` dependency
graph, and backend / frontend / operator-rollout ownership separated).
