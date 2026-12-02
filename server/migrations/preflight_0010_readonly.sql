-- preflight_0010_readonly.sql
-- READ-ONLY preflight for migration 0010 (seed Favorites) against the SHARED
-- Supabase DB. Run as the migration OPERATOR (postgres). SELECT-only: it
-- creates/alters/drops NOTHING, writes no rows, and changes no permissions or RLS.
-- Safe to run repeatedly. Contains placeholders only — no secrets.
--
-- PURPOSE: confirm the shared dev DB is at the expected PRE-rollout baseline
-- before 0010 is ever applied. Expectations below are the PRE-rollout state
-- (ledger 0001-0009; none of the 0010 ids present; Original Tacos and Burritos
-- untouched). After rollout the expectations FLIP (A lists 0001-0010; the id
-- checks C-G then LIST the seeded rows) — do not re-run as a post-rollout check
-- without re-reading each \echo.
--
-- 0010 adds NO column (seed only), so there is no column-existence check and no
-- schema-before-code hazard: the running backend already selects every column
-- 0010 touches.
--
-- IF REALITY DIFFERS FROM AN EXPECTATION: STOP. Do not apply, delete, or
-- overwrite anything. Investigate (design.md §7) and resolve the discrepancy
-- first. A collision in C-G, a non-0001-0009 ledger in A, or a changed
-- Tacos/Burritos baseline in H/I all mean the DB is not in the assumed state.
--
-- Usage (operator; password via a HIDDEN prompt, NEVER in the URL/args/history):
--   read -rs "?operator DB password: " PGPASSWORD; echo; export PGPASSWORD
--   /Applications/Postgres.app/Contents/Versions/latest/bin/psql \
--     "postgresql://postgres.PROJECT_REF@POOLER_HOST:5432/postgres?sslmode=verify-full&sslrootcert=/abs/path/prod-ca.crt" \
--     -X -v ON_ERROR_STOP=1 \
--     -c "SET default_transaction_read_only = on;" -c "BEGIN READ ONLY;" \
--     -f server/migrations/preflight_0010_readonly.sql -c "ROLLBACK;"
--   unset PGPASSWORD
-- (Replace PROJECT_REF, POOLER_HOST, and the CA path with your operator values.
--  verify-full + sslrootcert keep the verified-TLS chain. Nothing prints the
--  password. The read-only transaction is belt-and-suspenders over the SELECT-only
--  body.)

\echo '== A. ledger: expect EXACTLY 0001-0009 present, 0010 ABSENT =='
SELECT filename FROM public.schema_migrations ORDER BY filename;
\echo '-- A2. count must be 9; 0010 must NOT appear (expect zero rows) --'
SELECT count(*) AS ledger_count FROM public.schema_migrations;
SELECT filename FROM public.schema_migrations
 WHERE filename = '0010_seed_favorites.sql';

\echo '== B. 0010 menu_item id COLLISION check (any row here is UNEXPECTED; expect zero) =='
SELECT id, name, category FROM public.menu_item
 WHERE id IN ('shrimp-cocktail','fajitas','chimichanga','taquitos','quesadilla-deluxe',
              'quesadilla-supreme','mexican-nachos','chicken-nachos','torta')
 ORDER BY id;
\echo '-- B2. any item already in category favorites is UNEXPECTED (expect zero rows) --'
SELECT id, name FROM public.menu_item WHERE category='favorites' ORDER BY id;

\echo '== C. 0010 item_variant id COLLISION check (expect zero rows) =='
SELECT id, item_id FROM public.item_variant
 WHERE id IN ('shrimp-cocktail-base','fajitas-base','chimichanga-base','taquitos-base',
              'quesadilla-deluxe-base','quesadilla-supreme-base','mexican-nachos-base',
              'chicken-nachos-base','torta-base')
 ORDER BY id;

\echo '== D. 0010 modifier_group id COLLISION check (expect zero rows) =='
SELECT id, name FROM public.modifier_group
 WHERE id IN ('fajitas-protein','chimichanga-protein','taquitos-protein','torta-protein',
              'quesadilla-addon','nachos-addon','chicken-nachos-extra','deluxe-tortilla')
 ORDER BY id;

\echo '== E. 0010 modifier_option id COLLISION check (all 27; expect zero rows) =='
SELECT id, group_id FROM public.modifier_option
 WHERE id IN (
   'fajitas-steak','fajitas-chicken','fajitas-shrimp',
   'chimichanga-shredded-beef','chimichanga-shredded-chicken',
   'taquitos-shredded-beef','taquitos-shredded-chicken',
   'torta-steak','torta-chicken','torta-shredded-beef','torta-shredded-chicken','torta-grilled-veggies',
   'quesadilla-steak','quesadilla-chicken','quesadilla-shredded-beef','quesadilla-shredded-chicken',
   'quesadilla-grilled-veggies','quesadilla-grilled-fish','quesadilla-grilled-shrimp',
   'nachos-steak','nachos-chicken','nachos-shredded-beef','nachos-shredded-chicken','nachos-grilled-veggies',
   'chicken-nachos-extra-chicken',
   'deluxe-tortilla-flour','deluxe-tortilla-two-corn')
 ORDER BY id;

\echo '== F. 0010 variant<->group link COLLISION check (expect zero rows) =='
SELECT variant_id, group_id FROM public.variant_modifier_group
 WHERE (variant_id, group_id) IN (
   ('fajitas-base','fajitas-protein'),
   ('chimichanga-base','chimichanga-protein'),
   ('taquitos-base','taquitos-protein'),
   ('torta-base','torta-protein'),
   ('quesadilla-deluxe-base','deluxe-tortilla'),
   ('quesadilla-deluxe-base','quesadilla-addon'),
   ('quesadilla-supreme-base','quesadilla-addon'),
   ('mexican-nachos-base','nachos-addon'),
   ('chicken-nachos-base','chicken-nachos-extra'))
 ORDER BY variant_id, group_id;

\echo '== G. Original Tacos BASELINE — must be unchanged (regression guard) =='
\echo '-- G1. five Original Tacos present & active, in display order --'
SELECT id, name, is_active, sort_order
FROM public.menu_item
WHERE category='original-tacos' AND is_active
ORDER BY sort_order, id;
\echo '-- G2. Taco Suave base price (expect 525) and double-meat (expect 150) --'
SELECT iv.base_price_cents,
       (SELECT double_meat_price_delta_cents FROM public.variant_modifier_group
         WHERE variant_id='taco-suave-base' AND group_id='protein') AS suave_double_meat
FROM public.item_variant iv
WHERE iv.id='taco-suave-base' AND iv.is_default AND iv.is_active;

\echo '== H. Burritos BASELINE — must be unchanged (regression guard) =='
\echo '-- H1. seven burritos present & active, in display order --'
SELECT id, name, is_active, sort_order
FROM public.menu_item
WHERE category='burritos' AND is_active
ORDER BY sort_order, id;
\echo '-- H2. Burrito Grande base price (expect 1349) and a doubleable protein (expect 299) --'
SELECT iv.base_price_cents,
       (SELECT double_portion_price_delta_cents FROM public.modifier_option
         WHERE id='burrito-steak') AS burrito_steak_double_portion
FROM public.item_variant iv
WHERE iv.id='burrito-grande-base' AND iv.is_default AND iv.is_active;

\echo '== I. current_user sanity (should be the operator role, e.g. postgres) =='
SELECT current_user;
