#!/usr/bin/env bash
#
# verify_f5_kids.sh — Feature 5 (Kids Menu) migration verification against a
# PRIVATE, DISPOSABLE PostgreSQL cluster. Never Supabase, never the retained local
# cluster, never a shared/retained test DB. Covers BOTH deployment paths for 0011:
#
#   PATH A (fresh install): run the REAL runner on an empty DB -> applies the full
#     0001-0011 order and seeds the Kids Menu.
#   PATH B (upgrade): simulate an existing Feature-4 deployment (0001-0010 already
#     applied+recorded), then run the REAL runner -> it SKIPs 0001-0010 and APPLYs
#     only 0011.
#
# On BOTH paths it asserts the confirmed Kids Menu contract (requirements §Confirmed
# rules) and that Original Tacos, Burritos, AND Favorites are byte-for-byte unchanged
# by 0011 (items, variants, modifier groups, options, AND variant<->group links
# compared before and after, on the upgrade path).
#
# ===========================================================================
# SAFETY DESIGN — revised after an earlier accidental deletion of a retained DB,
# and hardened per static review:
#
#   (A) PRIVATE DISPOSABLE CLUSTER (blocker #4). This harness does NOT create
#       databases or roles inside the retained local cluster (the Postgres.app
#       cluster on :5432). Instead it `initdb`s a brand-new cluster into a
#       throwaway data directory and starts it on a UNIQUE, loopback-only port.
#       Because menu_backend (created by migration 0003) and every test database
#       live ONLY inside this private cluster, teardown is "stop the server and
#       remove its data directory" — the role can never overlap with, adopt, or
#       drop anything in the retained cluster. There is NO DROP DATABASE / DROP
#       ROLE against a shared cluster anywhere in this script, and NO reliance on
#       "absent before, present after" to infer ownership of menu_backend.
#
#   (B) DISABLED BY DEFAULT. Running a private cluster is still a local DB
#       operation. This script will NOT initialize or start anything unless the
#       operator explicitly opts in with F5_ALLOW_PRIVATE_CLUSTER=1. Without it,
#       the script prints the plan (what it WOULD do) and exits 0 — safe for
#       `bash -n`, review, and mocked-command tests. (Planning keeps B5 incomplete:
#       do not set the flag yet.)
#
#   (C) CHECKED EXISTENCE QUERIES (blocker #1). Every resource/scalar query goes
#       through psql with ON_ERROR_STOP and its exit status is checked. A query
#       FAILURE aborts the run; it is NEVER interpreted as "absent"/"0"/"ok".
#
#   (D) RECORD-AFTER-SUCCESS (blocker #2). A database name is only ever used after
#       its CREATE DATABASE returns success; the private-cluster teardown removes
#       the whole data directory, so there is no per-name drop list to get wrong.
#       Any CREATE failure aborts immediately.
#
#   (E) EXACT-NAME DB CHECK + CLUSTER IDENTITY (blocker #3 + extra review item).
#       current_database() is compared with `=` against the exact generated name.
#       Before ANY create/migration, setup also asserts `show port` == the computed
#       private port AND `show data_directory` resolves (realpath) to the exact
#       PGDATA this run created. The computed port is range-validated and MUST NOT
#       be 5432. Any mismatch aborts before a single CREATE DATABASE.
#
#   (F) CHECKED RUNNER + LEDGER-INIT STATUS (blocker #5). Every run_migrations.sh
#       invocation and the upgrade ledger-init capture and assert `$?`; a non-zero
#       runner status fails the run BEFORE any idempotency/skip assertion.
#
#   (G) FAIL-SAFE TEARDOWN, PRESERVED EXIT STATUS (blockers #1 + #6). Teardown acts
#       ONLY on the server bound to this run's EXACT PGDATA (via `pg_ctl -D PGDATA
#       status`/`stop`), never by port scan and never by killing processes. It
#       removes PGDATA ONLY when the server is CONFIRMED stopped (status 3). On a
#       failed/timed-out/uncertain start or stop — including when CLUSTER_STARTED=0
#       but a postmaster may still be up — it RETAINS the directory, prints its
#       path and the retained log, and exits NONZERO. Deletion is tightened to the
#       exact mktemp dir, matching basename, and this run's RUN_ID pattern (a bare
#       /tmp or /var/folders prefix is not sufficient). Cleanup never masks a body
#       failure; the final code is (body/setup fail) OR (cleanup fail).
#
# This harness does NOT edit migration 0003 or any historical migration.
#
# Usage:
#   server/migrations/verify_f5_kids.sh            # prints plan, does nothing
#   F5_ALLOW_PRIVATE_CLUSTER=1 server/migrations/verify_f5_kids.sh   # runs it
#
# Optional overrides: PG_BINDIR (dir containing initdb/pg_ctl/psql), PGPORT_BASE.

set -u -o pipefail

# --- Resolve PostgreSQL binaries (initdb/pg_ctl/psql) from one bindir ---------
# Default to the Postgres.app bin dir (same version used elsewhere in this repo),
# but every binary is resolved from PG_BINDIR so the private cluster uses a
# matching initdb/pg_ctl. psql is ONLY ever pointed at the private cluster.
PG_BINDIR="${PG_BINDIR:-/Applications/Postgres.app/Contents/Versions/latest/bin}"
INITDB="$PG_BINDIR/initdb"
PG_CTL="$PG_BINDIR/pg_ctl"
PSQL="$PG_BINDIR/psql"

HOST=127.0.0.1
RUN_ID="$$_$(date +%Y%m%d%H%M%S)"
# Unique, loopback-only port for the private cluster (avoid 5432 entirely).
PGPORT_BASE="${PGPORT_BASE:-55432}"
PGPORT="$(( PGPORT_BASE + ($$ % 2000) ))"
MIGDIR="$(cd "$(dirname "$0")" && pwd)"

DB_FRESH="wana_f5_fresh_${RUN_ID}"
DB_UPG="wana_f5_upgrade_${RUN_ID}"
# Admin connection to the PRIVATE cluster's default 'postgres' db (set after start).
ADMIN=""
URL_FRESH=""
URL_UPG=""

PGDATA_DIR=""          # set by setup_private_cluster (exact mktemp -d path)
PGDATA_BASENAME=""     # expected basename of PGDATA_DIR (for deletion tightening)
PG_LOGFILE=""          # pg_ctl start/stop log, retained on failure for diagnosis
CLUSTER_STARTED=0      # 1 only after start succeeded AND identity was verified
START_ATTEMPTED=0      # 1 once we invoke pg_ctl start (even if it fails/times out)

FAILED=0
CLEANUP_FAILED=0
ABORTED=0            # set when a setup/query precondition hard-fails (FATAL path)
BODY_COMPLETED=0    # set to 1 ONLY when the body reaches its end normally
fail() { echo "FAIL: $*" >&2; FAILED=1; }
pass() { echo "PASS: $*"; }
die()  { echo "FATAL: $*" >&2; ABORTED=1; exit 1; }

# --- Checked scalar query (blocker #1) ---------------------------------------
# Runs a single-value SELECT against $1 (a connection URL), prints the trimmed
# value on stdout, and returns psql's exit status. Callers MUST check the status
# and treat a non-zero as a hard error (never as "absent").
qck() {
  local url="$1" sql="$2" out rc
  out="$("$PSQL" -X "$url" -At -v ON_ERROR_STOP=1 -c "$sql" 2>&1)"; rc=$?
  printf '%s' "$out"
  return $rc
}

# Convenience: run a checked scalar query or abort the whole script.
# Usage: val="$(qck_or_die "$URL" "select ...")" || exit 1
qck_or_die() {
  local url="$1" sql="$2" out rc
  out="$(qck "$url" "$sql")"; rc=$?
  if [ $rc -ne 0 ]; then
    echo "FATAL: query failed (rc=$rc) against ${url%%\?*}: $sql" >&2
    echo "       psql said: $out" >&2
    ABORTED=1          # ensure the trap exits non-zero even via `|| exit 1`
    return 1
  fi
  printf '%s' "$out"
}

echo "=== F5 Kids Menu verification — run ${RUN_ID} ==="
echo "PG_BINDIR=$PG_BINDIR  PGPORT(private)=$PGPORT"

# --- Plan / opt-in gate (blocker #4 prep; keep B5 incomplete) ----------------
if [ "${F5_ALLOW_PRIVATE_CLUSTER:-0}" != "1" ]; then
  cat <<PLAN

PLAN (not executed — set F5_ALLOW_PRIVATE_CLUSTER=1 to run):
  1. initdb a PRIVATE cluster in a fresh temp PGDATA (mktemp -d).
  2. Start it on 127.0.0.1:${PGPORT} ONLY (listen_addresses=127.0.0.1, no unix
     socket outside PGDATA), fully isolated from the retained :5432 cluster.
  3. CREATE DATABASE ${DB_FRESH} and ${DB_UPG} inside the PRIVATE cluster.
  4. PATH A: run the real runner (0001-0011) on ${DB_FRESH}; assert ledger +
     Kids Menu contract.
  5. PATH B: apply 0001-0010 (checked) on ${DB_UPG}, snapshot Tacos/Burritos/
     Favorites, run the real runner (checked) to add 0011, re-assert, and diff the
     snapshots (items + variants + groups + options + links) before vs after.
  6. Teardown: pg_ctl -D PGDATA stop (fast), re-confirm it is down (status 3), then
     rm -rf ONLY that exact PGDATA. If stop/state is uncertain, RETAIN the dir,
     report its path + retained log, and exit nonzero. No DROP against any shared
     cluster; menu_backend lives only in the private cluster.

Nothing was initialized, started, created, or dropped.
PLAN
  # No trap is installed yet and nothing was created; exit cleanly.
  exit 0
fi

# ---------------------------------------------------------------------------
# Verify the PG binaries exist before touching anything.
# ---------------------------------------------------------------------------
for b in "$INITDB" "$PG_CTL" "$PSQL"; do
  [ -x "$b" ] || { echo "FATAL: required binary not executable: $b (set PG_BINDIR)"; ABORTED=1; exit 2; }
done

# --- Validate the computed private port (blocker #2) -------------------------
# Must be a plausible unprivileged TCP port and MUST NOT be 5432 (the retained
# Postgres.app cluster). No trap is installed yet, so a bad port exits cleanly.
case "$PGPORT" in
  ''|*[!0-9]*) echo "FATAL: computed PGPORT '$PGPORT' is not numeric"; ABORTED=1; exit 2 ;;
esac
if [ "$PGPORT" -lt 1024 ] || [ "$PGPORT" -gt 65535 ]; then
  echo "FATAL: computed PGPORT $PGPORT out of the allowed 1024-65535 range"; ABORTED=1; exit 2
fi
if [ "$PGPORT" -eq 5432 ]; then
  echo "FATAL: computed PGPORT is 5432 (the retained cluster); refusing to run"; ABORTED=1; exit 2
fi

# --- Teardown preserves the body's status (blockers #6, #4) ------------------
# Destroys the ENTIRE private cluster (stop + remove its data dir). It never runs
# DROP DATABASE/ROLE against a shared cluster — there is nothing shared to drop.
# `pg_ctl status -D PGDATA` returns: 0 = server running (that exact data dir),
# 3 = no server running (that exact data dir), other = unable to determine.
# We only ever act on the server bound to THIS run's exact PGDATA_DIR — never by
# port scan, never by killing processes.
RETAINED=0            # 1 when teardown deliberately leaves PGDATA intact
cluster_status() { "$PG_CTL" -D "$PGDATA_DIR" status >/dev/null 2>&1; echo $?; }

cleanup() {
  echo; echo "=== teardown (this run's private cluster only) ==="

  local stopped_ok=0 st
  if [ "$START_ATTEMPTED" -eq 1 ] && [ -n "$PGDATA_DIR" ] && [ -d "$PGDATA_DIR" ]; then
    # A start was attempted. Even on a timeout/failed start a postmaster MAY be
    # running against this PGDATA, so we must check and stop it — NOT rely on
    # CLUSTER_STARTED. Query the status of THIS exact PGDATA.
    st="$(cluster_status)"
    if [ "$st" = "3" ]; then
      echo "  pg_ctl: no server running for this PGDATA (status 3)"
      stopped_ok=1
    elif [ "$st" = "0" ]; then
      echo "  pg_ctl: server running for this PGDATA; requesting fast stop"
      if "$PG_CTL" -D "$PGDATA_DIR" -m fast -w -t 30 stop >>"${PG_LOGFILE:-/dev/null}" 2>&1; then
        # Re-confirm it is actually down before trusting the stop.
        st="$(cluster_status)"
        if [ "$st" = "3" ]; then echo "  stopped and confirmed down (status 3)"; stopped_ok=1
        else echo "  WARN: post-stop status uncertain (status $st)" >&2; fi
      else
        echo "  WARN: pg_ctl stop failed" >&2
      fi
    else
      echo "  WARN: pg_ctl status indeterminate (status $st) — cannot confirm stopped state" >&2
    fi
  elif [ "$START_ATTEMPTED" -eq 0 ]; then
    # No start was ever attempted (e.g. initdb failed). Nothing to stop.
    stopped_ok=1
  fi

  # Fail-safe removal (blocker #1): only remove PGDATA when we are CERTAIN the
  # server is stopped. On any uncertainty, retain the directory, report its path,
  # and mark cleanup failed (nonzero exit). Never kill unrelated processes.
  if [ -n "$PGDATA_DIR" ] && [ -d "$PGDATA_DIR" ]; then
    if [ "$stopped_ok" -ne 1 ]; then
      RETAINED=1; CLEANUP_FAILED=1
      echo "  RETAINED (server state uncertain): $PGDATA_DIR" >&2
      echo "  Inspect/stop it manually with: \"$PG_CTL\" -D \"$PGDATA_DIR\" status" >&2
      [ -n "$PG_LOGFILE" ] && echo "  Server log retained at: $PG_LOGFILE" >&2
    else
      # Tighten deletion to the EXACT mktemp dir AND its expected basename
      # (blocker #2): both the full path and the basename must match what this run
      # created, under the temp root. A bare /tmp or /var/folders prefix is NOT
      # sufficient on its own.
      local base; base="$(basename "$PGDATA_DIR")"
      local tmproot="${TMPDIR:-/tmp}"
      if [ "$base" = "$PGDATA_BASENAME" ] \
         && [ -n "$PGDATA_BASENAME" ] \
         && { case "$PGDATA_DIR" in "${tmproot%/}/"*|/var/folders/*|/tmp/*) true ;; *) false ;; esac; } \
         && case "$base" in wana_f5_pgdata_${RUN_ID}.*) true ;; *) false ;; esac; then
        if rm -rf "$PGDATA_DIR"; then echo "  removed $PGDATA_DIR"
        else echo "  WARN: failed to remove $PGDATA_DIR" >&2; CLEANUP_FAILED=1; RETAINED=1; fi
      else
        RETAINED=1; CLEANUP_FAILED=1
        echo "  RETAINED (path/basename did not match this run's mktemp dir): $PGDATA_DIR" >&2
      fi
    fi
  fi

  # Final status = (body failure OR setup abort OR an early/unexpected exit before
  # the body completed) OR cleanup failure. A body/setup failure is NEVER masked by
  # cleanup succeeding. BODY_COMPLETED guards against any mid-body `|| exit 1` whose
  # ABORTED flag was set in a command-substitution subshell and thus lost here.
  if [ "$FAILED" -ne 0 ] || [ "$ABORTED" -ne 0 ] || [ "$BODY_COMPLETED" -ne 1 ]; then
    echo "RESULT: FAILURES PRESENT (body/setup did not complete cleanly)"
    [ "$RETAINED" -eq 1 ] && echo "NOTE: PGDATA retained at $PGDATA_DIR"
    exit 1
  elif [ "$CLEANUP_FAILED" -ne 0 ]; then
    echo "RESULT: body OK but TEARDOWN FAILED (PGDATA may be retained: $PGDATA_DIR)"
    exit 1
  fi
  exit 0
}
trap cleanup EXIT

# ---------------------------------------------------------------------------
# Set up and start the private cluster.
# ---------------------------------------------------------------------------
setup_private_cluster() {
  PGDATA_DIR="$(mktemp -d "${TMPDIR:-/tmp}/wana_f5_pgdata_${RUN_ID}.XXXXXX")" \
    || die "mktemp failed"
  PGDATA_BASENAME="$(basename "$PGDATA_DIR")"
  PG_LOGFILE="${PGDATA_DIR}.log"    # sibling of PGDATA; retained for diagnosis
  echo "  PGDATA=$PGDATA_DIR"
  echo "  LOG=$PG_LOGFILE"
  "$INITDB" -D "$PGDATA_DIR" -U postgres --auth=trust --encoding=UTF8 >"$PG_LOGFILE" 2>&1 \
    || die "initdb failed (see $PG_LOGFILE)"

  # Mark that a start is being attempted BEFORE invoking pg_ctl. A failed or
  # timed-out start may still leave a postmaster running; teardown must check the
  # actual server state for this PGDATA rather than trusting CLUSTER_STARTED.
  START_ATTEMPTED=1
  # Loopback TCP only; keep the unix socket inside PGDATA (not /tmp) for isolation.
  if ! "$PG_CTL" -D "$PGDATA_DIR" -l "$PG_LOGFILE" \
        -o "-p $PGPORT -c listen_addresses=127.0.0.1 -k '$PGDATA_DIR'" \
        -w -t 30 start >>"$PG_LOGFILE" 2>&1; then
    # Do NOT remove anything here — teardown decides based on actual server state.
    die "pg_ctl start failed or timed out (see $PG_LOGFILE); teardown will verify server state"
  fi

  ADMIN="postgresql://postgres@${HOST}:${PGPORT}/postgres"
  URL_FRESH="postgresql://postgres@${HOST}:${PGPORT}/${DB_FRESH}"
  URL_UPG="postgresql://postgres@${HOST}:${PGPORT}/${DB_UPG}"

  # --- Cluster IDENTITY (blocker #2): both the port AND the data_directory must
  #     resolve to exactly what THIS run created, before any CREATE/migration.
  local port datadir
  port="$(qck_or_die "$ADMIN" "show port")" || exit 1
  [ "$port" = "$PGPORT" ] || die "connected cluster port '$port' != expected $PGPORT"
  datadir="$(qck_or_die "$ADMIN" "show data_directory")" || exit 1
  # Compare by real path where possible so symlinked temp roots (e.g. macOS
  # /tmp -> /private/tmp) do not cause a false mismatch.
  local want got
  want="$(cd "$PGDATA_DIR" 2>/dev/null && pwd -P)"
  got="$(cd "$datadir"   2>/dev/null && pwd -P)"
  if [ -z "$want" ] || [ -z "$got" ] || [ "$want" != "$got" ]; then
    die "cluster data_directory '$datadir' (resolved '$got') != this run's PGDATA '$PGDATA_DIR' (resolved '$want')"
  fi

  # Only now is the cluster both up AND confirmed to be ours.
  CLUSTER_STARTED=1
  echo "  cluster identity verified: port=$PGPORT data_directory=$datadir"
}

# Create a database (blocker #2: use the name only after CREATE succeeds).
create_db() {
  local name="$1" url="$2" cur
  "$PSQL" -X "$ADMIN" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$name\";" >/dev/null 2>&1 \
    || die "CREATE DATABASE $name failed"
  # blocker #3: exact-name comparison, not a prefix.
  cur="$(qck_or_die "$url" "select current_database()")" || exit 1
  [ "$cur" = "$name" ] || die "current_database()='$cur' != expected '$name'"
}

# Checked migration-runner invocation (blocker #5). Echoes the runner output to
# the named output variable via stdout; returns the runner's exit status.
run_runner() {   # $1=DB_URL ; prints combined output; returns runner rc
  DB_URL="$1" PSQL="$PSQL" "$MIGDIR/run_migrations.sh" 2>&1
}

# Scalar read against a test DB that ABORTS on query failure (blocker #1).
q() { qck_or_die "$1" "$2"; }

# ---------------------------------------------------------------------------
# Shared assertion block: the confirmed Kids Menu contract on a migrated DB ($1).
# ---------------------------------------------------------------------------
assert_kids_contract() {
  local U="$1" tag="$2" v

  v="$(q "$U" "select string_agg(id,',' order by sort_order) from public.menu_item where category='kids-menu' and is_active")" || exit 1
  [ "$v" = "kids-mini-taco,kids-two-taquitos,kids-mini-quesadilla,kids-bean-cheese-burrito" ] \
    && pass "[$tag] four kids meals present, in order" || fail "[$tag] kids items='$v'"

  v="$(q "$U" "select string_agg(iv.item_id||'='||iv.base_price_cents,',' order by mi.sort_order)
    from public.item_variant iv join public.menu_item mi on mi.id=iv.item_id
    where mi.category='kids-menu' and iv.is_default and iv.is_active")" || exit 1
  [ "$v" = "kids-mini-taco=999,kids-two-taquitos=999,kids-mini-quesadilla=999,kids-bean-cheese-burrito=999" ] \
    && pass "[$tag] all four base prices = 999" || fail "[$tag] prices='$v'"

  # Shared side group: rice+beans / double rice / double beans 0; fries +99.
  v="$(q "$U" "select string_agg(id||':'||price_delta_cents,',' order by sort_order) from public.modifier_option where group_id='kids-side'")" || exit 1
  [ "$v" = "kids-side-rice-beans:0,kids-side-double-rice:0,kids-side-double-beans:0,kids-side-fries:99" ] \
    && pass "[$tag] side group: rice/double rice/double beans 0, fries +99" || fail "[$tag] side='$v'"

  # Shared drink group: 13 options, all 0, incl. No Drink; NO bottled water/Gatorade/Jarritos.
  v="$(q "$U" "select count(*) from public.modifier_option where group_id='kids-drink'")" || exit 1
  [ "$v" = "13" ] && pass "[$tag] drink group has 13 options" || fail "[$tag] drink count=$v"
  v="$(q "$U" "select count(*) from public.modifier_option where group_id='kids-drink' and price_delta_cents<>0")" || exit 1
  [ "$v" = "0" ] && pass "[$tag] every drink option is 0 (included)" || fail "[$tag] non-zero drink options=$v"
  v="$(q "$U" "select count(*) from public.modifier_option where group_id='kids-drink' and id='kids-drink-none'")" || exit 1
  [ "$v" = "1" ] && pass "[$tag] drink group includes a 'No Drink' option" || fail "[$tag] no-drink option count=$v"
  v="$(q "$U" "select count(*) from public.modifier_option where group_id='kids-drink' and (lower(name) like '%bottled water%' or lower(name) like '%gatorade%' or lower(name) like '%jarritos%')")" || exit 1
  [ "$v" = "0" ] && pass "[$tag] drink group excludes bottled water / Gatorade / Jarritos" || fail "[$tag] disallowed drinks present=$v"

  # #1 Mini Taco required protein (4 meats, all 0).
  v="$(q "$U" "select string_agg(id||':'||price_delta_cents,',' order by sort_order) from public.modifier_option where group_id='kids-mini-taco-protein'")" || exit 1
  [ "$v" = "kids-taco-steak:0,kids-taco-chicken:0,kids-taco-shredded-beef:0,kids-taco-shredded-chicken:0" ] \
    && pass "[$tag] Mini Taco protein: four meats, all 0" || fail "[$tag] taco protein='$v'"

  # #2 Two Taquitos choice (3 options, all 0).
  v="$(q "$U" "select string_agg(id||':'||price_delta_cents,',' order by sort_order) from public.modifier_option where group_id='kids-taquitos-choice'")" || exit 1
  [ "$v" = "kids-taquitos-both-beef:0,kids-taquitos-both-chicken:0,kids-taquitos-one-each:0" ] \
    && pass "[$tag] Two Taquitos: both beef / both chicken / one of each, all 0" || fail "[$tag] taquitos='$v'"

  # #3 tortilla choice (flour/corn, free).
  v="$(q "$U" "select string_agg(id||':'||price_delta_cents,',' order by sort_order) from public.modifier_option where group_id='kids-quesadilla-tortilla'")" || exit 1
  [ "$v" = "kids-quesadilla-flour:0,kids-quesadilla-corn:0" ] \
    && pass "[$tag] Quesadilla tortilla: flour/corn, free" || fail "[$tag] tortilla='$v'"

  # Shared optional meat add-on (4 meats, each +199).
  v="$(q "$U" "select string_agg(id||':'||price_delta_cents,',' order by sort_order) from public.modifier_option where group_id='kids-meat-addon'")" || exit 1
  [ "$v" = "kids-addon-steak:199,kids-addon-chicken:199,kids-addon-shredded-beef:199,kids-addon-shredded-chicken:199" ] \
    && pass "[$tag] added-meat group: four meats, each +199" || fail "[$tag] addon='$v'"

  # Selection limits: side/drink/protein/taquitos/tortilla required 1/1; add-on 0/1.
  v="$(q "$U" "select string_agg(distinct min_select||'/'||max_select,',')
    from public.variant_modifier_group where group_id in ('kids-side','kids-drink','kids-mini-taco-protein','kids-taquitos-choice','kids-quesadilla-tortilla')")" || exit 1
  [ "$v" = "1/1" ] && pass "[$tag] side/drink/protein/taquitos/tortilla groups are required 1/1" || fail "[$tag] required limits='$v'"
  v="$(q "$U" "select string_agg(distinct min_select||'/'||max_select,',')
    from public.variant_modifier_group where group_id='kids-meat-addon'")" || exit 1
  [ "$v" = "0/1" ] && pass "[$tag] added-meat group is optional choose-at-most-one 0/1" || fail "[$tag] addon limits='$v'"

  # Group composition per item (independence + correct membership).
  v="$(q "$U" "select string_agg(group_id,',' order by sort_order) from public.variant_modifier_group where variant_id='kids-mini-taco-base'")" || exit 1
  [ "$v" = "kids-mini-taco-protein,kids-side,kids-drink" ] && pass "[$tag] Mini Taco: protein + side + drink" || fail "[$tag] taco groups='$v'"
  v="$(q "$U" "select string_agg(group_id,',' order by sort_order) from public.variant_modifier_group where variant_id='kids-two-taquitos-base'")" || exit 1
  [ "$v" = "kids-taquitos-choice,kids-side,kids-drink" ] && pass "[$tag] Two Taquitos: choice + side + drink (no add-on)" || fail "[$tag] taquitos groups='$v'"
  v="$(q "$U" "select string_agg(group_id,',' order by sort_order) from public.variant_modifier_group where variant_id='kids-mini-quesadilla-base'")" || exit 1
  [ "$v" = "kids-quesadilla-tortilla,kids-meat-addon,kids-side,kids-drink" ] && pass "[$tag] Mini Quesadilla: tortilla + add-on + side + drink" || fail "[$tag] quesadilla groups='$v'"
  v="$(q "$U" "select string_agg(group_id,',' order by sort_order) from public.variant_modifier_group where variant_id='kids-bean-cheese-burrito-base'")" || exit 1
  [ "$v" = "kids-meat-addon,kids-side,kids-drink" ] && pass "[$tag] Bean & Cheese Burrito: add-on + side + drink (no tortilla)" || fail "[$tag] burrito groups='$v'"

  # Shared groups reused across items.
  v="$(q "$U" "select count(distinct variant_id) from public.variant_modifier_group where group_id='kids-side'")" || exit 1
  [ "$v" = "4" ] && pass "[$tag] kids-side shared by all four meals" || fail "[$tag] side shared by=$v"
  v="$(q "$U" "select count(distinct variant_id) from public.variant_modifier_group where group_id='kids-drink'")" || exit 1
  [ "$v" = "4" ] && pass "[$tag] kids-drink shared by all four meals" || fail "[$tag] drink shared by=$v"
  v="$(q "$U" "select count(distinct variant_id) from public.variant_modifier_group where group_id='kids-meat-addon'")" || exit 1
  [ "$v" = "2" ] && pass "[$tag] kids-meat-addon shared by #3 + #4 only" || fail "[$tag] addon shared by=$v"

  # No seafood / grilled veggies / doubling anywhere in kids.
  v="$(q "$U" "select count(*) from public.modifier_option mo
    where mo.group_id in (select distinct vmg.group_id from public.variant_modifier_group vmg
      join public.item_variant iv on iv.id=vmg.variant_id join public.menu_item mi on mi.id=iv.item_id
      where mi.category='kids-menu')
      and (mo.double_portion_price_delta_cents is not null or mo.double_meat_available
           or lower(mo.name) like '%shrimp%' or lower(mo.name) like '%fish%' or lower(mo.name) like '%veggie%')")" || exit 1
  [ "$v" = "0" ] && pass "[$tag] kids: no seafood/grilled veggies/doubleable options" || fail "[$tag] disallowed kids options=$v"
  v="$(q "$U" "select count(*) from public.variant_modifier_group vmg
    join public.item_variant iv on iv.id=vmg.variant_id join public.menu_item mi on mi.id=iv.item_id
    where mi.category='kids-menu' and vmg.double_meat_price_delta_cents is not null")" || exit 1
  [ "$v" = "0" ] && pass "[$tag] kids links: double_meat all NULL" || fail "[$tag] non-null double_meat links=$v"

  # Price checks (computed from DB deltas): 999 / 1098 (fries) / 1198 (meat) / 1297 (meat+fries).
  v="$(q "$U" "select
      (select base_price_cents from public.item_variant where id='kids-mini-quesadilla-base')
      ||','||
      ((select base_price_cents from public.item_variant where id='kids-mini-quesadilla-base')
       + (select price_delta_cents from public.modifier_option where id='kids-side-fries'))
      ||','||
      ((select base_price_cents from public.item_variant where id='kids-mini-quesadilla-base')
       + (select price_delta_cents from public.modifier_option where id='kids-addon-steak'))
      ||','||
      ((select base_price_cents from public.item_variant where id='kids-mini-quesadilla-base')
       + (select price_delta_cents from public.modifier_option where id='kids-addon-steak')
       + (select price_delta_cents from public.modifier_option where id='kids-side-fries'))")" || exit 1
  [ "$v" = "999,1098,1198,1297" ] && pass "[$tag] price checks: 999 / 1098 fries / 1198 meat / 1297 meat+fries" || fail "[$tag] price checks='$v'"
}

# ---------------------------------------------------------------------------
# Regression snapshot helpers (blocker #7): capture the FULL Tacos+Burritos
# catalog (items + variants + options + variant<->group links) as a stable,
# ordered string so it can be compared byte-for-byte before vs after 0011.
# ---------------------------------------------------------------------------
# Each snapshot serializes rows with row_to_json aggregated in an explicit ORDER
# BY (blocker #4): JSON encodes every field unambiguously (nulls, embedded commas,
# pipes) so no hand-built delimiter can collide; a stable ORDER makes the whole
# aggregate comparable byte-for-byte. `coalesce(json_agg(...), '[]')` keeps an
# empty result stable rather than NULL.
TBC="('original-tacos','burritos','favorites')"   # categories under regression guard

snapshot_items() {   # $1=URL — menu_item incl. name (blocker #4)
  q "$1" "select coalesce(json_agg(r order by r.category, r.sort_order, r.id)::text,'[]')
          from (select id, name, description, is_active, category, sort_order
                from public.menu_item where category in $TBC) r"
}
snapshot_variants() {  # item_variant incl. name (blocker #4)
  q "$1" "select coalesce(json_agg(r order by r.item_id, r.id)::text,'[]')
          from (select iv.id, iv.item_id, iv.name, iv.base_price_cents, iv.is_default, iv.is_active
                from public.item_variant iv join public.menu_item mi on mi.id=iv.item_id
                where mi.category in $TBC) r"
}
snapshot_groups() {   # modifier_group id/name/label for groups used by tacos/burritos (blocker #4)
  q "$1" "select coalesce(json_agg(r order by r.id)::text,'[]')
          from (select mg.id, mg.name, mg.label
                from public.modifier_group mg
                where mg.id in (
                  select distinct vmg.group_id from public.variant_modifier_group vmg
                  join public.item_variant iv on iv.id=vmg.variant_id
                  join public.menu_item mi on mi.id=iv.item_id
                  where mi.category in $TBC)) r"
}
snapshot_options() {  # options belonging to any group used by a taco/burrito variant
  q "$1" "select coalesce(json_agg(r order by r.group_id, r.sort_order, r.id)::text,'[]')
          from (select mo.id, mo.group_id, mo.name, mo.price_delta_cents, mo.sort_order,
                       mo.double_meat_available, mo.double_portion_price_delta_cents
                from public.modifier_option mo
                where mo.group_id in (
                  select distinct vmg.group_id from public.variant_modifier_group vmg
                  join public.item_variant iv on iv.id=vmg.variant_id
                  join public.menu_item mi on mi.id=iv.item_id
                  where mi.category in $TBC)) r"
}
snapshot_links() {
  q "$1" "select coalesce(json_agg(r order by r.variant_id, r.group_id)::text,'[]')
          from (select vmg.variant_id, vmg.group_id, vmg.min_select, vmg.max_select,
                       vmg.sort_order, vmg.double_meat_price_delta_cents
                from public.variant_modifier_group vmg
                join public.item_variant iv on iv.id=vmg.variant_id
                join public.menu_item mi on mi.id=iv.item_id
                where mi.category in $TBC) r"
}

# ===========================================================================
# EXECUTION (only reached when F5_ALLOW_PRIVATE_CLUSTER=1).
# ===========================================================================

# Expected full ledger after 0011 — defined ONCE, before EITHER path (blocker #3),
# so a failed fresh-install path can never leave it unset for the upgrade path.
exp_ledger="0001_create_catalog.sql,0002_one_active_default.sql,0003_access_policies.sql,0004_seed_taco_suave.sql,0005_menu_item_category.sql,0006_double_meat_columns.sql,0007_seed_original_tacos.sql,0008_double_portion_column.sql,0009_seed_burritos.sql,0010_seed_favorites.sql,0011_seed_kids_menu.sql"

echo "=== setting up private disposable cluster ==="
setup_private_cluster

# ---- PATH A: fresh install -------------------------------------------------
echo "=== PATH A: fresh install (real runner, empty DB) ==="
create_db "$DB_FRESH" "$URL_FRESH"
planA="$(run_runner "$URL_FRESH")"; rcA=$?
echo "$planA" | sed 's/^/  runner: /'
if [ $rcA -ne 0 ]; then fail "[fresh] runner exited non-zero ($rcA)"; else
  appliedA="$(printf '%s\n' "$planA" | grep -cE 'recorded 00(0[1-9]|1[01])')"
  [ "$appliedA" = "11" ] && pass "[fresh] runner applied all eleven migrations" || fail "[fresh] applied=$appliedA (expected 11)"
  ledgerA="$(q "$URL_FRESH" "select string_agg(filename,',' order by filename) from public.schema_migrations")" || exit 1
  [ "$ledgerA" = "$exp_ledger" ] && pass "[fresh] ledger = 0001..0011" || fail "[fresh] ledger='$ledgerA'"
  assert_kids_contract "$URL_FRESH" "fresh"
fi

# ---- PATH B: upgrade -------------------------------------------------------
echo "=== PATH B: upgrade from a Feature-4 deployment (0001-0010 already applied) ==="
create_db "$DB_UPG" "$URL_UPG"

# Upgrade ledger init — status checked (blocker #5).
if ! "$PSQL" -X "$URL_UPG" -v ON_ERROR_STOP=1 --single-transaction >/dev/null 2>&1 <<'SQL'
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  applied_by TEXT NOT NULL DEFAULT current_user);
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schema_migrations FROM PUBLIC;
SQL
then
  fail "[upgrade] ledger initialization failed"
else
  upg_ok=1
  for f in 0001_create_catalog.sql 0002_one_active_default.sql 0003_access_policies.sql \
           0004_seed_taco_suave.sql 0005_menu_item_category.sql 0006_double_meat_columns.sql \
           0007_seed_original_tacos.sql 0008_double_portion_column.sql 0009_seed_burritos.sql \
           0010_seed_favorites.sql; do
    if ! "$PSQL" -X "$URL_UPG" -v ON_ERROR_STOP=1 --single-transaction \
          -f "$MIGDIR/$f" \
          -c "INSERT INTO public.schema_migrations (filename) VALUES ('$f');" >/dev/null 2>&1; then
      fail "[upgrade] applying $f failed"; upg_ok=0; break
    fi
  done

  if [ "$upg_ok" -eq 1 ]; then
    pre_ledger="$(q "$URL_UPG" "select count(*) from public.schema_migrations")" || exit 1
    pre_kids="$(q "$URL_UPG" "select count(*) from public.menu_item where category='kids-menu'")" || exit 1
    [ "$pre_ledger" = "10" ] && pass "[upgrade] starting ledger has the ten Feature-4 migrations" || fail "[upgrade] pre_ledger=$pre_ledger"
    [ "$pre_kids" = "0" ] && pass "[upgrade] pre-upgrade: no kids-menu seeded" || fail "[upgrade] pre_kids=$pre_kids"

    # blocker #7/#4: full Tacos/Burritos/Favorites snapshot BEFORE 0011 (items incl.
    # name, variants incl. name, modifier groups, options, and links).
    before_items="$(snapshot_items "$URL_UPG")"    || exit 1
    before_vars="$(snapshot_variants "$URL_UPG")"  || exit 1
    before_groups="$(snapshot_groups "$URL_UPG")"  || exit 1
    before_opts="$(snapshot_options "$URL_UPG")"   || exit 1
    before_links="$(snapshot_links "$URL_UPG")"    || exit 1

    echo "=== PATH B: run the real runner (must SKIP 0001-0010, APPLY 0011) ==="
    planB="$(run_runner "$URL_UPG")"; rcB=$?
    echo "$planB" | sed 's/^/  runner: /'
    if [ $rcB -ne 0 ]; then
      fail "[upgrade] runner exited non-zero ($rcB)"
    else
      skippedB="$(printf '%s\n' "$planB" | grep -c 'SKIP (recorded):')"
      appliedB="$(printf '%s\n' "$planB" | grep -cE 'recorded 0011')"
      [ "$skippedB" = "10" ] && pass "[upgrade] runner skipped the 10 already-recorded migrations" || fail "[upgrade] skipped=$skippedB (expected 10)"
      [ "$appliedB" = "1" ] && pass "[upgrade] runner applied exactly 0011" || fail "[upgrade] applied=$appliedB (expected 1)"
      ledgerB="$(q "$URL_UPG" "select string_agg(filename,',' order by filename) from public.schema_migrations")" || exit 1
      [ "$ledgerB" = "$exp_ledger" ] && pass "[upgrade] ledger = 0001..0011" || fail "[upgrade] ledger='$ledgerB'"

      assert_kids_contract "$URL_UPG" "upgrade"

      # blocker #7/#4: full Tacos/Burritos/Favorites snapshot AFTER 0011, vs before.
      after_items="$(snapshot_items "$URL_UPG")"   || exit 1
      after_vars="$(snapshot_variants "$URL_UPG")" || exit 1
      after_groups="$(snapshot_groups "$URL_UPG")" || exit 1
      after_opts="$(snapshot_options "$URL_UPG")"  || exit 1
      after_links="$(snapshot_links "$URL_UPG")"   || exit 1
      [ "$before_items"  = "$after_items"  ] && pass "[upgrade] REGRESSION Tacos/Burritos/Favorites items (incl. name) unchanged by 0011"     || fail "[upgrade] items changed by 0011"
      [ "$before_vars"   = "$after_vars"   ] && pass "[upgrade] REGRESSION Tacos/Burritos/Favorites variants (incl. name/price) unchanged by 0011" || fail "[upgrade] variants changed by 0011"
      [ "$before_groups" = "$after_groups" ] && pass "[upgrade] REGRESSION Tacos/Burritos/Favorites modifier groups (id/name/label) unchanged by 0011" || fail "[upgrade] groups changed by 0011"
      [ "$before_opts"   = "$after_opts"   ] && pass "[upgrade] REGRESSION Tacos/Burritos/Favorites modifier options unchanged by 0011" || fail "[upgrade] options changed by 0011"
      [ "$before_links"  = "$after_links"  ] && pass "[upgrade] REGRESSION Tacos/Burritos/Favorites group links unchanged by 0011"      || fail "[upgrade] links changed by 0011"

      # Idempotency only asserted AFTER a confirmed-successful runner (blocker #5).
      echo "=== PATH B: second runner run is idempotent (applies nothing) ==="
      plan2="$(run_runner "$URL_UPG")"; rc2=$?
      if [ $rc2 -ne 0 ]; then
        fail "[upgrade] second runner run exited non-zero ($rc2)"
      else
        again_applied="$(printf '%s\n' "$plan2" | grep -cE 'APPLY:')"
        [ "$again_applied" = "0" ] && pass "[upgrade] second run: nothing to APPLY" || fail "[upgrade] second run APPLY=$again_applied"
      fi
    fi
  fi
fi

echo
echo "============================================================"
if [ "$FAILED" -eq 0 ]; then echo "BODY RESULT: ALL F5 KIDS MENU CHECKS PASSED"; else echo "BODY RESULT: FAILURES PRESENT"; fi
# The body reached its end normally (every stage ran). Any earlier `exit 1`/die
# skips this line, so the trap will treat it as a failure.
BODY_COMPLETED=1
# Final exit status is decided by the cleanup trap (preserves body/setup status).
