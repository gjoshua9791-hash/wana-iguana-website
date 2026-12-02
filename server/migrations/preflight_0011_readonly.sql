-- preflight_0011_readonly.sql
-- READ-ONLY preflight for migration 0011 (seed Kids Menu) against the SHARED
-- Supabase DB. Run as the migration OPERATOR (postgres). SELECT-only: it
-- creates/alters/drops NOTHING, writes no rows, and changes no permissions or RLS.
-- Safe to run repeatedly. Contains placeholders only — no secrets.
--
-- PURPOSE: confirm the shared dev DB is at the expected PRE-rollout baseline
-- before 0011 is ever applied. Expectations below are the PRE-rollout state
-- (ledger 0001-0010; none of the 0011 ids present; Original Tacos / Burritos /
-- Favorites untouched). After rollout the expectations FLIP (A lists 0001-0011;
-- the id checks C-G then LIST the seeded rows) — do not re-run as a post-rollout
-- check without re-reading each \echo.
--
-- 0011 adds NO column (seed only), so there is no column-existence check and no
-- schema-before-code hazard: the running backend already selects every column
-- 0011 touches.
--
-- IF REALITY DIFFERS FROM AN EXPECTATION: STOP. Do not apply, delete, or
-- overwrite anything. Investigate (design.md §7) and resolve the discrepancy
-- first. A collision in B-F, a non-0001-0010 ledger in A, or a changed
-- Tacos/Burritos/Favorites baseline in G-I all mean the DB is not in the assumed
-- state.
--
-- Usage (operator; password via a HIDDEN prompt, NEVER in the URL/args/history):
--   read -rs "?operator DB password: " PGPASSWORD; echo; export PGPASSWORD
--   /Applications/Postgres.app/Contents/Versions/latest/bin/psql \
--     "postgresql://postgres.PROJECT_REF@POOLER_HOST:5432/postgres?sslmode=verify-full&sslrootcert=/abs/path/prod-ca.crt" \
--     -X -v ON_ERROR_STOP=1 \
--     -c "SET default_transaction_read_only = on;" -c "BEGIN READ ONLY;" \
--     -f server/migrations/preflight_0011_readonly.sql -c "ROLLBACK;"
--   unset PGPASSWORD
-- (Replace PROJECT_REF, POOLER_HOST, and the CA path with your operator values.
--  verify-full + sslrootcert keep the verified-TLS chain. Nothing prints the
--  password. The read-only transaction is belt-and-suspenders over the SELECT-only
--  body.)

\echo '== A. ledger: expect EXACTLY 0001-0010 present, 0011 ABSENT =='
SELECT filename FROM public.schema_migrations ORDER BY filename;
\echo '-- A2. count must be 10; 0011 must NOT appear (expect zero rows) --'
SELECT count(*) AS ledger_count FROM public.schema_migrations;
SELECT filename FROM public.schema_migrations
 WHERE filename = '0011_seed_kids_menu.sql';

\echo '== B. 0011 menu_item id COLLISION check (any row here is UNEXPECTED; expect zero) =='
SELECT id, name, category FROM public.menu_item
 WHERE id IN ('kids-mini-taco','kids-two-taquitos','kids-mini-quesadilla','kids-bean-cheese-burrito')
 ORDER BY id;
\echo '-- B2. any item already in category kids-menu is UNEXPECTED (expect zero rows) --'
SELECT id, name FROM public.menu_item WHERE category='kids-menu' ORDER BY id;

\echo '== C. 0011 item_variant id COLLISION check (expect zero rows) =='
SELECT id, item_id FROM public.item_variant
 WHERE id IN ('kids-mini-taco-base','kids-two-taquitos-base','kids-mini-quesadilla-base','kids-bean-cheese-burrito-base')
 ORDER BY id;

\echo '== D. 0011 modifier_group id COLLISION check (expect zero rows) =='
SELECT id, name FROM public.modifier_group
 WHERE id IN ('kids-side','kids-drink','kids-mini-taco-protein','kids-taquitos-choice',
              'kids-quesadilla-tortilla','kids-meat-addon')
 ORDER BY id;

\echo '== E. 0011 modifier_option id COLLISION check (all 30; expect zero rows) =='
SELECT id, group_id FROM public.modifier_option
 WHERE id IN (
   'kids-side-rice-beans','kids-side-double-rice','kids-side-double-beans','kids-side-fries',
   'kids-drink-pepsi','kids-drink-pepsi-zero','kids-drink-dr-pepper','kids-drink-crush-orange',
   'kids-drink-starry','kids-drink-pink-lemonade','kids-drink-raspberry-tea','kids-drink-unsweetened-tea',
   'kids-drink-horchata','kids-drink-jamaica','kids-drink-orange-bang','kids-drink-cup-water','kids-drink-none',
   'kids-taco-steak','kids-taco-chicken','kids-taco-shredded-beef','kids-taco-shredded-chicken',
   'kids-taquitos-both-beef','kids-taquitos-both-chicken','kids-taquitos-one-each',
   'kids-quesadilla-flour','kids-quesadilla-corn',
   'kids-addon-steak','kids-addon-chicken','kids-addon-shredded-beef','kids-addon-shredded-chicken')
 ORDER BY id;

\echo '== F. 0011 variant<->group link COLLISION check (all 13; expect zero rows) =='
SELECT variant_id, group_id FROM public.variant_modifier_group
 WHERE (variant_id, group_id) IN (
   ('kids-mini-taco-base','kids-mini-taco-protein'),
   ('kids-mini-taco-base','kids-side'),
   ('kids-mini-taco-base','kids-drink'),
   ('kids-two-taquitos-base','kids-taquitos-choice'),
   ('kids-two-taquitos-base','kids-side'),
   ('kids-two-taquitos-base','kids-drink'),
   ('kids-mini-quesadilla-base','kids-quesadilla-tortilla'),
   ('kids-mini-quesadilla-base','kids-meat-addon'),
   ('kids-mini-quesadilla-base','kids-side'),
   ('kids-mini-quesadilla-base','kids-drink'),
   ('kids-bean-cheese-burrito-base','kids-meat-addon'),
   ('kids-bean-cheese-burrito-base','kids-side'),
   ('kids-bean-cheese-burrito-base','kids-drink'))
 ORDER BY variant_id, group_id;

\echo '== G. Original Tacos BASELINE — must be unchanged (regression guard) =='
\echo '-- G1. five Original Tacos present & active, in display order --'
SELECT id, name, is_active, sort_order
FROM public.menu_item WHERE category='original-tacos' AND is_active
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
FROM public.menu_item WHERE category='burritos' AND is_active
ORDER BY sort_order, id;
\echo '-- H2. Burrito Grande base (expect 1349) and burrito-steak double-portion (expect 299) --'
SELECT iv.base_price_cents,
       (SELECT double_portion_price_delta_cents FROM public.modifier_option
         WHERE id='burrito-steak') AS burrito_steak_double_portion
FROM public.item_variant iv
WHERE iv.id='burrito-grande-base' AND iv.is_default AND iv.is_active;

\echo '== I. Favorites BASELINE — must be unchanged (regression guard) =='
\echo '-- I1. nine favorites present & active, in display order --'
SELECT id, name, is_active, sort_order
FROM public.menu_item WHERE category='favorites' AND is_active
ORDER BY sort_order, id;
\echo '-- I2. Fajitas base (expect 1899) and fajitas-shrimp delta/double (expect 350/349) --'
SELECT iv.base_price_cents,
       (SELECT price_delta_cents FROM public.modifier_option WHERE id='fajitas-shrimp') AS shrimp_delta,
       (SELECT double_portion_price_delta_cents FROM public.modifier_option WHERE id='fajitas-shrimp') AS shrimp_double
FROM public.item_variant iv
WHERE iv.id='fajitas-base' AND iv.is_default AND iv.is_active;

\echo '== J. current_user sanity (should be the operator role, e.g. postgres) =='
SELECT current_user;
