-- Migration: 0010_seed_favorites
-- Feature 4 — Database-back the Favorites category (seed only)
-- Seeds the nine confirmed Favorites items, their default variants, the required
-- protein-choice groups, the optional add-on groups, the zero-cost tortilla prep
-- group, and per-option double-portion surcharges. Confirmed values only
-- (requirements §Confirmed rules); no taco or burrito charge is carried over; no
-- rule is inferred from display-name text.
--
-- Transaction *body* (no BEGIN/COMMIT); the operator wraps it atomically with the
-- ledger INSERT. ON CONFLICT DO NOTHING makes a retried apply safe. Schema-
-- qualified. Reuses the existing schema + the 0008 double-portion column; adds no
-- column. Depends on 0001-0009 already applied.
--
-- MODELING (per design §2):
--   * Required choose-one protein groups (min 1 / max 1): fajitas-protein,
--     chimichanga-protein, taquitos-protein, torta-protein. Protein is a free
--     choice (price_delta 0) EXCEPT Fajitas shrimp (+350 over the 1899 base, i.e.
--     the confirmed 2249 "with shrimp" price). Second portion via
--     double_portion_price_delta_cents: meats 299, Fajitas shrimp 349; grilled
--     veggies NULL (no double); Taquitos NULL on both (no double, no substitutions).
--   * Optional add-on groups (min 0 / max 1): quesadilla-addon (shared by Deluxe +
--     Supreme), nachos-addon (Mexican Nachos, NO seafood), chicken-nachos-extra
--     (extra chicken). "Choose at most one" is what makes veggies and a protein
--     mutually exclusive. Confirmed deltas: meats +299, grilled veggies +250,
--     quesadilla seafood +349. Second portion: meats 299, quesadilla seafood 349;
--     grilled veggies NULL (never doubled); extra chicken NULL (not re-doubled).
--   * Zero-cost tortilla prep (min 1 / max 1): deluxe-tortilla, two options at
--     price_delta 0 (one flour / two corn), double_portion NULL.
--   * Shrimp Cocktail is a FIXED item: no groups, no options (renders a plain row).
--   * Supreme's included veggies are part of the base item, NOT an option, so no
--     option can remove them; the shared "Extra Grilled Veggies" add-on (+250) is an
--     extra portion on Supreme and an added portion on Deluxe (one shared option, see
--     design §2c). Mexican Nachos uses its own "Add Grilled Veggies" option.
--   * double_meat_available stays FALSE and every link's
--     double_meat_price_delta_cents stays NULL: Favorites uses per-option
--     double_portion, never the taco group-level double-meat fields.

-- ---------------------------------------------------------------------------
-- 1. Items (category = 'favorites'; sort_order = display order).
-- ---------------------------------------------------------------------------
INSERT INTO public.menu_item (id, name, description, is_active, category, sort_order) VALUES
  ('shrimp-cocktail',    'Shrimp Cocktail',    '18 shrimp, avocado slices, pico de gallo, and lots of lemon.',                                                                                                            TRUE, 'favorites', 1),
  ('fajitas',            'Fajitas',            'Grilled fajita style steak or chicken, served with rice and beans, with sides of guacamole, sour cream, and pico de gallo. With shrimp: $22.49.',                            TRUE, 'favorites', 2),
  ('chimichanga',        'Chimichanga',        'Two crispy rolled flour tortillas filled with shredded beef or shredded chicken cut in half, then topped with guacamole, sour cream, and pico de gallo.',                     TRUE, 'favorites', 3),
  ('taquitos',           'Taquitos',           'Three crispy rolled corn tortillas filled with shredded beef or shredded chicken, with sides of guacamole and pico de gallo. (Meat substitutions not allowed)',              TRUE, 'favorites', 4),
  ('quesadilla-deluxe',  'Quesadilla Deluxe',  'Choice of one flour tortilla or two corn tortillas with melted cheese, with sides of guacamole, sour cream, and pico de gallo. Chicken or steak add on is $2.99.',            TRUE, 'favorites', 5),
  ('quesadilla-supreme', 'Quesadilla Supreme', 'Wheat tortilla filled with melted cheese, grilled peppers, onions, zucchini, and beans. Comes with sides of guacamole, sour cream, and pico de gallo. Chicken or steak add on is $2.99.', TRUE, 'favorites', 6),
  ('mexican-nachos',     'Mexican Nachos',     'Crispy corn tortilla chips with melted cheese, beans, guacamole, and sour cream. Chicken or steak add on is $2.99.',                                                          TRUE, 'favorites', 7),
  ('chicken-nachos',     'Chicken Nachos',     'Crispy corn tostadas made with chicken, beans, melted cheese, topped with guacamole, sour cream, and pico de gallo.',                                                        TRUE, 'favorites', 8),
  ('torta',              'Torta',              'Steak or chicken on toasted Mexican bread with beans, lettuce, guacamole, and chopped tomato.',                                                                             TRUE, 'favorites', 9)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Default variants (confirmed base prices, integer cents).
-- ---------------------------------------------------------------------------
INSERT INTO public.item_variant (id, item_id, name, base_price_cents, is_default, is_active) VALUES
  ('shrimp-cocktail-base',    'shrimp-cocktail',    'Base', 2299, TRUE, TRUE),
  ('fajitas-base',            'fajitas',            'Base', 1899, TRUE, TRUE),
  ('chimichanga-base',        'chimichanga',        'Base', 1349, TRUE, TRUE),
  ('taquitos-base',           'taquitos',           'Base', 1049, TRUE, TRUE),
  ('quesadilla-deluxe-base',  'quesadilla-deluxe',  'Base', 1049, TRUE, TRUE),
  ('quesadilla-supreme-base', 'quesadilla-supreme', 'Base', 1349, TRUE, TRUE),
  ('mexican-nachos-base',     'mexican-nachos',     'Base', 1199, TRUE, TRUE),
  ('chicken-nachos-base',     'chicken-nachos',     'Base', 1449, TRUE, TRUE),
  ('torta-base',              'torta',              'Base', 1199, TRUE, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Modifier groups.
-- ---------------------------------------------------------------------------
INSERT INTO public.modifier_group (id, name, label) VALUES
  ('fajitas-protein',      'Fajitas protein',          'Choose one'),
  ('chimichanga-protein',  'Chimichanga protein',      'Choose one'),
  ('taquitos-protein',     'Taquitos protein',         'Choose one'),
  ('torta-protein',        'Torta protein',            'Choose one'),
  ('quesadilla-addon',     'Quesadilla add-on',        'Add one (optional)'),
  ('nachos-addon',         'Mexican Nachos add-on',    'Add one (optional)'),
  ('chicken-nachos-extra', 'Chicken Nachos extra',     'Add extra chicken?'),
  ('deluxe-tortilla',      'Deluxe tortilla choice',   'Choose a tortilla')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Options.
--    Columns: (id, group_id, name, price_delta_cents, sort_order,
--              double_meat_available, double_portion_price_delta_cents)
--    double_meat_available stays FALSE for all Favorites options (taco-only field).
-- ---------------------------------------------------------------------------
-- Fajitas protein: steak/chicken free (double +299); shrimp +350 over base
-- (confirmed 2249 total), extra shrimp +349.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('fajitas-steak',   'fajitas-protein', 'Steak',   0,   1, FALSE, 299),
  ('fajitas-chicken', 'fajitas-protein', 'Chicken', 0,   2, FALSE, 299),
  ('fajitas-shrimp',  'fajitas-protein', 'Shrimp',  350, 3, FALSE, 349)
ON CONFLICT (id) DO NOTHING;

-- Chimichanga protein: shredded beef/chicken, double +299.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('chimichanga-shredded-beef',    'chimichanga-protein', 'Shredded Beef',    0, 1, FALSE, 299),
  ('chimichanga-shredded-chicken', 'chimichanga-protein', 'Shredded Chicken', 0, 2, FALSE, 299)
ON CONFLICT (id) DO NOTHING;

-- Taquitos protein: shredded beef/chicken, NO substitutions, NO double portion.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('taquitos-shredded-beef',    'taquitos-protein', 'Shredded Beef',    0, 1, FALSE, NULL),
  ('taquitos-shredded-chicken', 'taquitos-protein', 'Shredded Chicken', 0, 2, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- Torta protein: four meats (double +299) + grilled veggies (no double).
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('torta-steak',            'torta-protein', 'Steak',            0, 1, FALSE, 299),
  ('torta-chicken',          'torta-protein', 'Chicken',          0, 2, FALSE, 299),
  ('torta-shredded-beef',    'torta-protein', 'Shredded Beef',    0, 3, FALSE, 299),
  ('torta-shredded-chicken', 'torta-protein', 'Shredded Chicken', 0, 4, FALSE, 299),
  ('torta-grilled-veggies',  'torta-protein', 'Grilled Veggies',  0, 5, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- Quesadilla add-on (shared Deluxe + Supreme): meats +299 (double 299),
-- "Extra Grilled Veggies" +250 (no double), seafood +349 (double 349).
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('quesadilla-steak',            'quesadilla-addon', 'Steak',                 299, 1, FALSE, 299),
  ('quesadilla-chicken',          'quesadilla-addon', 'Chicken',               299, 2, FALSE, 299),
  ('quesadilla-shredded-beef',    'quesadilla-addon', 'Shredded Beef',         299, 3, FALSE, 299),
  ('quesadilla-shredded-chicken', 'quesadilla-addon', 'Shredded Chicken',      299, 4, FALSE, 299),
  ('quesadilla-grilled-veggies',  'quesadilla-addon', 'Extra Grilled Veggies', 250, 5, FALSE, NULL),
  ('quesadilla-grilled-fish',     'quesadilla-addon', 'Grilled Fish',          349, 6, FALSE, 349),
  ('quesadilla-grilled-shrimp',   'quesadilla-addon', 'Grilled Shrimp',        349, 7, FALSE, 349)
ON CONFLICT (id) DO NOTHING;

-- Mexican Nachos add-on: meats +299 (double 299), "Add Grilled Veggies" +250
-- (no double). NO seafood.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('nachos-steak',            'nachos-addon', 'Steak',               299, 1, FALSE, 299),
  ('nachos-chicken',          'nachos-addon', 'Chicken',             299, 2, FALSE, 299),
  ('nachos-shredded-beef',    'nachos-addon', 'Shredded Beef',       299, 3, FALSE, 299),
  ('nachos-shredded-chicken', 'nachos-addon', 'Shredded Chicken',    299, 4, FALSE, 299),
  ('nachos-grilled-veggies',  'nachos-addon', 'Add Grilled Veggies', 250, 5, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- Chicken Nachos extra chicken: +299, the extra portion itself (not re-doubleable).
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('chicken-nachos-extra-chicken', 'chicken-nachos-extra', 'Extra Chicken', 299, 1, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- Deluxe tortilla prep: zero-cost required choose-one.
INSERT INTO public.modifier_option
  (id, group_id, name, price_delta_cents, sort_order, double_meat_available, double_portion_price_delta_cents) VALUES
  ('deluxe-tortilla-flour',    'deluxe-tortilla', 'One flour tortilla', 0, 1, FALSE, NULL),
  ('deluxe-tortilla-two-corn', 'deluxe-tortilla', 'Two corn tortillas', 0, 2, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 5. Variant <-> group links (selection limits; sort_order orders groups in the
--    item; double_meat_price_delta_cents = NULL everywhere for Favorites).
--    Shrimp Cocktail has NO links (plain item).
-- ---------------------------------------------------------------------------
INSERT INTO public.variant_modifier_group
  (variant_id, group_id, min_select, max_select, sort_order, double_meat_price_delta_cents) VALUES
  ('fajitas-base',            'fajitas-protein',      1, 1, 1, NULL),
  ('chimichanga-base',        'chimichanga-protein',  1, 1, 1, NULL),
  ('taquitos-base',           'taquitos-protein',     1, 1, 1, NULL),
  ('torta-base',              'torta-protein',        1, 1, 1, NULL),
  ('quesadilla-deluxe-base',  'deluxe-tortilla',      1, 1, 1, NULL),
  ('quesadilla-deluxe-base',  'quesadilla-addon',     0, 1, 2, NULL),
  ('quesadilla-supreme-base', 'quesadilla-addon',     0, 1, 1, NULL),
  ('mexican-nachos-base',     'nachos-addon',         0, 1, 1, NULL),
  ('chicken-nachos-base',     'chicken-nachos-extra', 0, 1, 1, NULL)
ON CONFLICT (variant_id, group_id) DO NOTHING;
