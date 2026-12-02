# Requirements — Feature 4: Database-back the Favorites category

## Status

**Draft for team review — PLANNING.** Builds on the completed Feature 1 (Taco Suave),
Feature 2 (Original Tacos), and Feature 3 (Burritos, `.kiro/specs/burritos-catalog/`).
It would reuse the existing category API, the five-table catalog schema, the read-only
verified-TLS access, and the in-place React menu rendering, extending them to the
**Favorites** category.

> **All nine base prices and ALL item rules are now RESTAURANT-CONFIRMED** (see
> [§ Confirmed rules](#confirmed-rules)), including the final open value — the
> second-portion (double) surcharge on the quesadillas and Mexican Nachos
> (+299 meat / +349 seafood). There are no pending questions; the feature is ready to
> design and seed.
>
> Confirmed values came from the restaurant, not from the website text. **No taco or
> burrito charge was auto-carried** — the confirmed Favorites surcharges (first add-on
> +$2.99 meat / +$2.50 veggies / +$3.49 seafood; second portion +$2.99 meat / +$3.49
> seafood) happen to resemble other features' numbers but were confirmed independently
> for Favorites. The descriptions in the inventory remain reference data (wording may
> differ from the confirmed rules; the confirmed rules win).

## Summary

Serve the **Favorites** category from PostgreSQL through the **existing** category
endpoint (`GET /api/menu/categories/:categoryId`, called with `favorites`) and render
it in place with the existing reusable menu card. As with Burritos, the backend
route/query/mapper are already generic and already support multiple modifier groups
per item; the new backend work would be a seed migration (plus a column only if a new
modifier shape is confirmed that the current schema cannot express — see
[§ Reuse analysis](#reuse-analysis)). Frontend work is owned separately by the
teammate and is out of scope for this document.

A hard-coded server response does not satisfy the feature; data must come from
database rows (same rule as Features 1–3).

## The Favorites items (inventory)

Source: `src/data/menu.js`, category **"Favorites"** (no `note` on this category in
the data). Nine items, in display order. **"Base price"** is now
**restaurant-confirmed** (shown as the website string and the integer cents to seed);
**"Proposed stable id"** is a suggested immutable slug following the existing
convention (lowercase, hyphenated, unique across the catalog). Ids are proposals for
review — none is seeded yet. Descriptions are verbatim website reference text.

| # | Name | Base price (confirmed) | cents | Proposed stable id | Description (verbatim from menu.js) |
|---|------|------------------------|-------|--------------------|-------------------------------------|
| 1 | Shrimp Cocktail | $22.99 | 2299 | `shrimp-cocktail` | 18 shrimp, avocado slices, pico de gallo, and lots of lemon. |
| 2 | Fajitas | $18.99 | 1899 | `fajitas` | Grilled fajita style steak or chicken, served with rice and beans, with sides of guacamole, sour cream, and pico de gallo. With shrimp: $22.49. |
| 3 | Chimichanga | $13.49 | 1349 | `chimichanga` | Two crispy rolled flour tortillas filled with shredded beef or shredded chicken cut in half, then topped with guacamole, sour cream, and pico de gallo. |
| 4 | Taquitos | $10.49 | 1049 | `taquitos` | Three crispy rolled corn tortillas filled with shredded beef or shredded chicken, with sides of guacamole and pico de gallo. (Meat substitutions not allowed) |
| 5 | Quesadilla Deluxe | $10.49 | 1049 | `quesadilla-deluxe` | Choice of one flour tortilla or two corn tortillas with melted cheese, with sides of guacamole, sour cream, and pico de gallo. Chicken or steak add on is $2.99. |
| 6 | Quesadilla Supreme | $13.49 | 1349 | `quesadilla-supreme` | Wheat tortilla filled with melted cheese, grilled peppers, onions, zucchini, and beans. Comes with sides of guacamole, sour cream, and pico de gallo. Chicken or steak add on is $2.99. |
| 7 | Mexican Nachos | $11.99 | 1199 | `mexican-nachos` | Crispy corn tortilla chips with melted cheese, beans, guacamole, and sour cream. Chicken or steak add on is $2.99. |
| 8 | Chicken Nachos | $14.49 | 1449 | `chicken-nachos` | Crispy corn tostadas made with chicken, beans, melted cheese, topped with guacamole, sour cream, and pico de gallo. |
| 9 | Torta | $11.99 | 1199 | `torta` | Steak or chicken on toasted Mexican bread with beans, lettuce, guacamole, and chopped tomato. |

Notes on ids: proposed default-variant ids would follow the existing pattern
`<item-id>-base` (e.g. `shrimp-cocktail-base`). "Fajitas" is plural in the source; the
slug `fajitas` is kept to match the display name — confirm whether the restaurant
wants a singular/clearer slug. None of these slugs currently collide with seeded
`original-tacos`, `burritos`, or Taco ids (a collision preflight would run before any
apply, as for Burritos).

## Confirmed rules

Restaurant-confirmed. All money is integer cents. These rules — not the website
description wording — are authoritative. Every value below, including the
quesadilla/Mexican-Nachos second-portion surcharge, is confirmed.

### Per-item rules

- **Shrimp Cocktail — 2299.** Fixed item, **no options**. Seeds as a plain row
  (`modifierGroups: []`).

- **Fajitas — 1899.** **Choose exactly one protein; no mixing** (a required
  choose-one group). Two confirmed shapes for the choice:
  - **Steak** or **chicken**: base 1899, with an optional **second portion of the same
    meat for +299** (double steak/chicken → 1899 + 299 = **2198**).
  - **Shrimp**: 2249 (the 2249 price already **includes the first portion** of shrimp),
    with an optional **extra shrimp for +349** (double shrimp → 2249 + 349 = **2598**).
  - So the protein choice sets the base-equivalent price (steak/chicken keep 1899;
    shrimp is 2249, i.e. +350 over 1899), and the per-option second portion is +299 for
    meat / +349 for shrimp. Shrimp is **instead of** steak/chicken, not alongside.

- **Chimichanga — 1349.** Choose one: **shredded chicken** or **shredded beef**
  (required choose-one). **Double the selected meat for +299.**

- **Taquitos — 1049.** Same two choices (**shredded chicken / shredded beef**),
  **no substitutions**, and **no double portion** (no second-portion option at all).

- **Torta — 1199.** Choose one of five: **steak, chicken, shredded beef, shredded
  chicken, or grilled veggies** (required choose-one). **Double any of the four meats
  for +299.** Grilled veggies has **no** double portion.

- **Quesadilla Deluxe — 1049**, **Quesadilla Supreme — 1349**, **Mexican Nachos —
  1199.** Each is available **as-is with no add-on** (the add-on group is optional).
  Optional **added protein / veggies** (choose at most one):
  - one of the **four meats for +299**, **or**
  - **grilled veggies for +250**.
  - The **veggie add-on cannot be combined with an added protein** (they are mutually
    exclusive — one optional group, choose at most one option).
  - **Supreme already includes veggies**: its +250 is for **extra** veggies, and
    choosing a meat does **not** remove the included veggies.
  - **Quesadillas only (Deluxe + Supreme):** also offer **grilled fish or shrimp for
    +349** as add-on options in the same choose-one group. **Mexican Nachos does NOT
    offer seafood.**
  - **Quesadilla Deluxe** keeps its **tortilla choice — one flour tortilla OR two corn
    tortillas — at the same price** (a zero-cost required choose-one preparation group).
  - **Second portion (double) of the selected add-on — CONFIRMED:** a second portion of
    the selected **meat costs +299 again**; on the quesadillas, a second portion of the
    selected **fish or shrimp costs +349 again**. Mexican Nachos doubles meat only (no
    seafood). This applies to meat/seafood only — **the +250 grilled-veggies add-on is
    not doubled** (no second veggie portion beyond the one add-on).

- **Chicken Nachos — 1449.** **Chicken is included; no substitutions.** Optional
  **extra chicken for +299**.

### Add-on and double-portion surcharges (confirmed where noted)

| Surcharge | Amount | Applies to |
|---|---|---|
| First added meat (any of the four) | +299 | Quesadilla Deluxe/Supreme, Mexican Nachos, Chicken Nachos (extra chicken) |
| First added grilled veggies | +250 | Quesadilla Deluxe/Supreme, Mexican Nachos |
| First added seafood (grilled fish or shrimp) | +349 | Quesadilla Deluxe/Supreme **only** |
| Fajitas second portion of the chosen meat | +299 | Fajitas (steak/chicken) — **confirmed** |
| Fajitas extra shrimp | +349 | Fajitas (shrimp) — **confirmed** |
| Chimichanga / Torta double the selected meat | +299 | Chimichanga, Torta (four meats; not veggies) — **confirmed** |
| Quesadilla/Mexican-Nachos **second** portion of the selected meat | +299 | Quesadilla Deluxe/Supreme, Mexican Nachos — **confirmed** |
| Quesadilla **second** portion of the selected seafood | +349 | Quesadilla Deluxe/Supreme only — **confirmed** |
| Grilled-veggies add-on second portion | n/a | never doubled (no second veggie portion) — **confirmed** |

## Confirmed price examples (integer cents)

All computed from the confirmed rules; the design/tasks carry these as the exact
price-check fixtures. Prices come entirely from DB data (base + option delta + optional
second-portion delta); the frontend hard-codes none.

- **Fajitas** (1899): steak 1899; double steak 1899 + 299 = **2198**; shrimp
  1899 + 350 = **2249**; double shrimp 2249 + 349 = **2598**.
- **Chimichanga** (1349): shredded beef 1349; doubled 1349 + 299 = **1648**.
- **Taquitos** (1049): shredded chicken 1049 (no double portion offered).
- **Torta** (1199): grilled veggies 1199 (no double); steak 1199; double steak
  1199 + 299 = **1498**.
- **Quesadilla Deluxe** (1049): plain 1049; + steak 1049 + 299 = **1348**;
  **double steak 1049 + 299 + 299 = 1647**; + shrimp 1049 + 349 = **1398**;
  **double shrimp 1049 + 349 + 349 = 1747**; + grilled veggies 1049 + 250 = **1299**.
  Tortilla choice (flour / two corn) adds 0 in every case.
- **Quesadilla Supreme** (1349): plain 1349 (includes veggies); + extra veggies
  1349 + 250 = **1599**; + steak 1349 + 299 = **1648**; double steak
  1349 + 299 + 299 = **1947** (included veggies remain either way).
- **Mexican Nachos** (1199): plain 1199; + steak 1199 + 299 = **1498**; double steak
  1199 + 299 + 299 = **1797**; + grilled veggies 1199 + 250 = **1449**; no seafood.
- **Chicken Nachos** (1449): plain 1449; + extra chicken 1449 + 299 = **1748**.
- **Shrimp Cocktail** (2299): fixed, always **2299**.

Selection-rule invariants to enforce in the data and assert in tests:

- The quesadilla/nachos add-on group is **optional, choose at most one**
  (`min 0 / max 1`): a customer may add one meat, or one seafood (quesadillas only), or
  grilled veggies, or nothing — **never a protein and veggies together**.
- **Supreme keeps its included veggies** regardless of add-on: the +250 is *extra*
  veggies and choosing meat does not remove the included veggies (the included veggies
  are part of the base item, not an option, so no option toggles them off).
- **Grilled veggies is never doubled** (its `double_portion` is `null`); only meats and
  (quesadilla) seafood carry a second-portion amount.

## Reuse analysis

Now that the rules are confirmed, every Favorites shape maps onto **existing** catalog
structures and the **existing** additive columns. **No new schema column is needed.**

- **Plain item (no modifiers).** `menu_item` + one default `item_variant`, zero
  `variant_modifier_group` links → mapper emits `modifierGroups: []`, card renders a
  plain row. Fits **Shrimp Cocktail**.
- **Required choose-one protein group** (`min_select = 1, max_select = 1`, options at
  `price_delta_cents = 0` where the choice is free). Tacos / Burrito Group-A shape.
  Fits **Chimichanga** (2 options), **Taquitos** (2 options, no subs — a fixed set is
  just a 2-option group), and **Torta** (5 options). Also fits **Fajitas** with one
  twist below (shrimp carries a non-zero delta).
- **Per-option double portion via the existing 0008 column.** The confirmed meat/
  seafood doubling is exactly what `modifier_option.double_portion_price_delta_cents`
  expresses (the Burritos Classic model): per option, `null` = not doubleable, else the
  cents for a second portion. Use it for:
  - Chimichanga / Torta meats → `299`; Torta grilled veggies → `null`.
  - Fajitas steak/chicken → `299`; Fajitas shrimp → `349`.
  - Quesadilla Deluxe/Supreme + Mexican Nachos meats → `299`; quesadilla seafood → `349`
    (confirmed); grilled-veggies add-on → `null` (never doubled).
  This is a **reuse**, not a new column — the column already shipped in Feature 3.
- **Optional added-protein/veggies group, choose at most one** (`min_select = 0,
  max_select = 1`). Classic-Burrito `classic-protein` shape (optional, removable,
  per-option delta). Fits the **Quesadilla Deluxe / Quesadilla Supreme / Mexican
  Nachos** add-on, and the mutual-exclusion rule (veggies vs. a protein) falls out of
  `max_select = 1` for free. Confirmed per-option deltas: four meats `+299`, grilled
  veggies `+250`, and (quesadillas only) grilled fish/shrimp `+349`.
- **Zero-cost preparation choice.** The **Quesadilla Deluxe** tortilla choice (one
  flour / two corn) is a `min_select = 1, max_select = 1` group with two
  `price_delta_cents = 0` options — same selection shape as a protein group, just
  non-protein. No new structure.
- **Chicken Nachos extra-chicken.** Optional single-option group (`min 0 / max 1`) with
  one option at `+299`. Same optional-add shape.

Modeling decisions the confirmation resolved (previously open questions):

- **Fajitas "with shrimp" is an option-in-the-choice-group, not a separate variant.**
  Shrimp is **instead of** steak/chicken (no mixing), so model the protein group as
  required choose-one with options: steak `0`, chicken `0`, shrimp `+350` (2249 − 1899).
  Per-option double portion: steak/chicken `299`, shrimp `349`. This keeps everything in
  the single default variant — **no** multi-variant query/contract change is needed (the
  larger scope flagged earlier is avoided).
- **Add-on groups are NOT identical across the three add-on items**, so they should be
  **separate groups**, not one shared group:
  - Quesadilla Deluxe / Quesadilla Supreme: meats `+299`, veggies `+250`, fish `+349`,
    shrimp `+349`.
  - Mexican Nachos: meats `+299`, veggies `+250` (**no seafood**).
  Because the option sets differ (seafood present vs. absent), model two distinct
  optional groups: `quesadilla-addon` shared by the two quesadillas, and `nachos-addon`
  for Mexican Nachos. The two quesadillas **do** share one group (identical option set
  and deltas); the shared veggie option uses the label **"Extra Grilled Veggies"**,
  which reads correctly on Supreme (literally extra, on top of the included veggies) and
  on Deluxe (adds a portion of grilled veggies). See design §2c. The +250 price and
  `NULL` double-portion are identical on both, confirming one shared option is right.
- **No brand-new column.** Unlike Burritos (which introduced 0008), Favorites needs no
  new column: plain rows, choose-one groups, optional add-on groups, a zero-cost prep
  group, and the existing per-option double-portion column cover every confirmed rule.
  Revisit only if a later confirmation reveals a shape none of these expresses.

## Proposed small implementation scope

Deliberately minimal and additive, mirroring the Burritos backend split. Every rule is
confirmed, so the full seed can be designed now.

1. **Seed migration `0010_seed_favorites.sql`** (the next number after the current head
   `0009_seed_burritos.sql`): insert the nine `menu_item` rows (`category = 'favorites'`,
   `sort_order` by display order), one default `item_variant` each at the confirmed
   base price (cents in the inventory table), and the confirmed modifier
   groups/options/links — required choose-one protein groups, optional add-on groups
   (meats +299, veggies +250, quesadilla seafood +349), the Deluxe tortilla prep group,
   Chicken Nachos extra-chicken, and per-option `double_portion_price_delta_cents`
   (meats 299; Fajitas/quesadilla seafood 349; grilled veggies and Taquitos `null`).
   Schema-qualified, `ON CONFLICT DO NOTHING`, transaction *body* (no BEGIN/COMMIT),
   consistent with 0004/0007/0009.
2. **Runner list + README.** Append the new file to `run_migrations.sh`'s fixed
   `MIGRATIONS` array and to `server/migrations/README.md`'s apply-order table (the
   runner validates the ledger as a literal prefix, so a new file must be listed).
3. **No schema change.** Per [§ Reuse analysis](#reuse-analysis), every confirmed shape
   reuses existing structures and the existing 0008 double-portion column — **no new
   column is needed**.
4. **Verification (reusing the Feature-3 harness pattern).** A read-only preflight
   (ledger baseline; id-collision checks for all Favorites ids; Original-Tacos/Burritos
   baselines unchanged), an isolated-DB fresh+upgrade check, and an injected HTTP test
   of `GET /api/menu/categories/favorites`. No shared DB mutation during planning.
5. **Rollout (operator, later).** Dry-run → apply the new seed. The backend already
   selects existing columns (incl. 0008), so there is **no schema-before-code hazard**
   for Favorites (no new column). Documented in design §rollout when that doc is written.

### Explicitly out of scope for this planning doc

- Any `src/` change, the Burritos frontend contract, and existing task files — the
  teammate owns the Burritos frontend; this document does not touch them.
- Writing the seed, running any local or shared database command, applying migrations,
  committing, pushing, merging, or deploying.
- Other categories (Kids Menu, Combinations, Health Mex, Breakfasts, Specials, Sides,
  Drinks, Beer) — each is its own future feature.

## Next step

All rules are confirmed. `design.md` and `tasks.md` under this folder (drafted
alongside this revision) carry the design and the task breakdown, following the
Burritos spec structure.
