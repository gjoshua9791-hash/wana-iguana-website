-- Migration: 0011_seed_kids_menu
-- Feature 5 — Database-back the Kids Menu category (seed only)
-- Seeds the four confirmed Kids meals, their default variants (999 each), the
-- shared required side + drink groups, the per-item protein / taquitos / tortilla
-- choices, and the optional +199 meat add-on. Confirmed values only (requirements
-- §Confirmed rules); no adult taco/burrito/Favorites charge is carried over; no rule
-- is inferred from display-name text.
--
-- Transaction *body* (no BEGIN/COMMIT); the operator wraps it atomically with the
-- ledger INSERT. ON CONFLICT DO NOTHING makes a retried apply safe. Schema-
-- qualified. Reuses the existing schema; adds no column. Depends on 0001-0010.
--
-- MODELING (per design §2):
--   * Base price 999 for every meal; the only upcharges are fries (+99) and the
--     optional added meat (+199). Side/drink/protein/tortilla options are all 0.
--   * kids-side (shared, required 1/1): rice+beans / double rice / double beans at 0,
--     fries +99. Fries is one option in the choose-one group, so it inherently
--     replaces rice+beans. The included rice/beans is the default-equivalent option.
--   * kids-drink (shared, required 1/1): 12 drinks + "No Drink", ALL 0. "No Drink" is
--     a real 0-delta option so the required group is satisfiable without a price
--     change. NO bottled water, Gatorade, or Jarritos.
--   * kids-mini-taco-protein (#1, required 1/1): four meats, all 0.
--   * kids-taquitos-choice (#2, required 1/1): both beef / both chicken / one of each, 0.
--   * kids-quesadilla-tortilla (#3, required 1/1): flour / corn, free (0).
--   * kids-meat-addon (shared by #3 + #4, OPTIONAL 0/1): four meats, each +199; the
--     customer may select none. NO seafood, NO grilled veggies, NO double protein.
--   * Every option sets double_meat_available = FALSE and
--     double_portion_price_delta_cents = NULL; every link sets
--     double_meat_price_delta_cents = NULL (Kids uses none of those fields).
--
-- Expected counts (design §2): 4 items, 4 variants, 6 groups, 30 options, 13 links.

-- ---------------------------------------------------------------------------
-- 1. Items (category = 'kids-menu'; sort_order = display order).
-- ---------------------------------------------------------------------------
INSERT INTO public.menu_item (id, name, description, is_active, category, sort_order) VALUES
  ('kids-mini-taco',           '#1 Mini Taco',               'Choice of steak, chicken, shredded beef, or shredded chicken. Taco comes with lettuce, cheese, and pico de gallo. Includes a side and a drink.', TRUE, 'kids-menu', 1),
  ('kids-two-taquitos',        '#2 Two Taquitos',            'Two taquitos: both shredded beef, both shredded chicken, or one of each. Includes a side and a drink.',                                        TRUE, 'kids-menu', 2),
  ('kids-mini-quesadilla',     '#3 Mini Cheese Quesadilla',  'Cheese quesadilla on a flour or corn tortilla, with an optional added meat. Includes a side and a drink.',                                     TRUE, 'kids-menu', 3),
  ('kids-bean-cheese-burrito', '#4 Bean and Cheese Burrito', 'Bean and cheese burrito, with an optional added meat. Includes a side and a drink.',                                                            TRUE, 'kids-menu', 4)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Default variants (confirmed base price 999, integer cents).
-- ---------------------------------------------------------------------------
INSERT INTO public.item_variant (id, item_id, name, base_price_cents, is_default, is_active) VALUES
  ('kids-mini-taco-base',           'kids-mini-taco',           'Base', 999, TRUE, TRUE),
  ('kids-two-taquitos-base',        'kids-two-taquitos',        'Base', 999, TRUE, TRUE),
  ('kids-mini-quesadilla-base',     'kids-mini-quesadilla',     'Base', 999, TRUE, TRUE),
  ('kids-bean-cheese-burrito-base', 'kids-bean-cheese-burrito', 'Base', 999, TRUE, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Modifier groups (6).
-- ---------------------------------------------------------------------------
INSERT INTO public.modifier_group (id, name, label) VALUES
  ('kids-side',               'Kids side',             'Choose a side'),
  ('kids-drink',              'Kids drink',            'Choose a drink'),
  ('kids-mini-taco-protein',  'Kids mini taco protein','Choose one'),
  ('kids-taquitos-choice',    'Kids taquitos choice',  'Choose one'),
  ('kids-quesadilla-tortilla','Kids quesadilla tortilla','Choose a tortilla'),
  ('kids-meat-addon',         'Kids added meat',       'Add a meat? (optional)')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Options (30).
--    Columns: (id, group_id, name, price_delta_cents, sort_order,
--              double_meat_available, double_portion_price_delta_cents)
--    double_meat_available FALSE and double_portion NULL for ALL kids options.
-- ---------------------------------------------------------------------------
-- Shared side group: rice+beans / double rice / double beans at 0; fries +99.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('kids-side-rice-beans',   'kids-side', 'Rice and beans',                 0,  1, FALSE, NULL),
  ('kids-side-double-rice',  'kids-side', 'Double rice',                    0,  2, FALSE, NULL),
  ('kids-side-double-beans', 'kids-side', 'Double beans',                   0,  3, FALSE, NULL),
  ('kids-side-fries',        'kids-side', 'Fries (instead of rice & beans)', 99, 4, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- Shared drink group: 12 drinks + No Drink, ALL 0. No bottled water/Gatorade/Jarritos.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('kids-drink-pepsi',           'kids-drink', 'Pepsi',              0,  1, FALSE, NULL),
  ('kids-drink-pepsi-zero',      'kids-drink', 'Pepsi Zero Sugar',   0,  2, FALSE, NULL),
  ('kids-drink-dr-pepper',       'kids-drink', 'Dr Pepper',          0,  3, FALSE, NULL),
  ('kids-drink-crush-orange',    'kids-drink', 'Crush Orange',       0,  4, FALSE, NULL),
  ('kids-drink-starry',          'kids-drink', 'Starry',             0,  5, FALSE, NULL),
  ('kids-drink-pink-lemonade',   'kids-drink', 'Pink Lemonade',      0,  6, FALSE, NULL),
  ('kids-drink-raspberry-tea',   'kids-drink', 'Raspberry Iced Tea', 0,  7, FALSE, NULL),
  ('kids-drink-unsweetened-tea', 'kids-drink', 'Unsweetened Iced Tea', 0, 8, FALSE, NULL),
  ('kids-drink-horchata',        'kids-drink', 'Horchata',           0,  9, FALSE, NULL),
  ('kids-drink-jamaica',         'kids-drink', 'Jamaica',            0, 10, FALSE, NULL),
  ('kids-drink-orange-bang',     'kids-drink', 'Orange Bang',        0, 11, FALSE, NULL),
  ('kids-drink-cup-water',       'kids-drink', 'Cup Water',          0, 12, FALSE, NULL),
  ('kids-drink-none',            'kids-drink', 'No Drink',           0, 13, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- #1 Mini Taco protein: four meats, all 0.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('kids-taco-steak',            'kids-mini-taco-protein', 'Steak',            0, 1, FALSE, NULL),
  ('kids-taco-chicken',          'kids-mini-taco-protein', 'Chicken',          0, 2, FALSE, NULL),
  ('kids-taco-shredded-beef',    'kids-mini-taco-protein', 'Shredded Beef',    0, 3, FALSE, NULL),
  ('kids-taco-shredded-chicken', 'kids-mini-taco-protein', 'Shredded Chicken', 0, 4, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- #2 Two Taquitos: both beef / both chicken / one of each, all 0.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('kids-taquitos-both-beef',    'kids-taquitos-choice', 'Both shredded beef',    0, 1, FALSE, NULL),
  ('kids-taquitos-both-chicken', 'kids-taquitos-choice', 'Both shredded chicken', 0, 2, FALSE, NULL),
  ('kids-taquitos-one-each',     'kids-taquitos-choice', 'One of each',           0, 3, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- #3 Mini Quesadilla tortilla: flour / corn, free (0).
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('kids-quesadilla-flour', 'kids-quesadilla-tortilla', 'Flour tortilla', 0, 1, FALSE, NULL),
  ('kids-quesadilla-corn',  'kids-quesadilla-tortilla', 'Corn tortilla',  0, 2, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- Shared optional meat add-on (#3, #4): four meats, each +199.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('kids-addon-steak',            'kids-meat-addon', 'Steak',            199, 1, FALSE, NULL),
  ('kids-addon-chicken',          'kids-meat-addon', 'Chicken',          199, 2, FALSE, NULL),
  ('kids-addon-shredded-beef',    'kids-meat-addon', 'Shredded Beef',    199, 3, FALSE, NULL),
  ('kids-addon-shredded-chicken', 'kids-meat-addon', 'Shredded Chicken', 199, 4, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 5. Variant <-> group links (13). min/max are the selection limits; sort_order
--    orders the groups within the item. double_meat_price_delta_cents = NULL
--    everywhere for Kids.
-- ---------------------------------------------------------------------------
-- #1 Mini Taco: protein (1/1) + side (1/1) + drink (1/1).
INSERT INTO public.variant_modifier_group
  (variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents) VALUES
  ('kids-mini-taco-base', 'kids-mini-taco-protein', 1, 1, 1, NULL),
  ('kids-mini-taco-base', 'kids-side',              1, 1, 2, NULL),
  ('kids-mini-taco-base', 'kids-drink',             1, 1, 3, NULL)
ON CONFLICT (variant_id, group_id) DO NOTHING;

-- #2 Two Taquitos: taquitos choice (1/1) + side (1/1) + drink (1/1).
INSERT INTO public.variant_modifier_group
  (variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents) VALUES
  ('kids-two-taquitos-base', 'kids-taquitos-choice', 1, 1, 1, NULL),
  ('kids-two-taquitos-base', 'kids-side',            1, 1, 2, NULL),
  ('kids-two-taquitos-base', 'kids-drink',           1, 1, 3, NULL)
ON CONFLICT (variant_id, group_id) DO NOTHING;

-- #3 Mini Quesadilla: tortilla (1/1) + optional meat add-on (0/1) + side (1/1) + drink (1/1).
INSERT INTO public.variant_modifier_group
  (variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents) VALUES
  ('kids-mini-quesadilla-base', 'kids-quesadilla-tortilla', 1, 1, 1, NULL),
  ('kids-mini-quesadilla-base', 'kids-meat-addon',          0, 1, 2, NULL),
  ('kids-mini-quesadilla-base', 'kids-side',                1, 1, 3, NULL),
  ('kids-mini-quesadilla-base', 'kids-drink',               1, 1, 4, NULL)
ON CONFLICT (variant_id, group_id) DO NOTHING;

-- #4 Bean and Cheese Burrito: optional meat add-on (0/1) + side (1/1) + drink (1/1).
INSERT INTO public.variant_modifier_group
  (variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents) VALUES
  ('kids-bean-cheese-burrito-base', 'kids-meat-addon', 0, 1, 1, NULL),
  ('kids-bean-cheese-burrito-base', 'kids-side',       1, 1, 2, NULL),
  ('kids-bean-cheese-burrito-base', 'kids-drink',      1, 1, 3, NULL)
ON CONFLICT (variant_id, group_id) DO NOTHING;
