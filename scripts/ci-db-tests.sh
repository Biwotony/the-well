#!/usr/bin/env bash
# Run the full database test chain against a disposable PostgreSQL database.
#
# Migrations and database tests are auto-discovered so a new file cannot be
# silently skipped by CI the way hand-listed files were. Ordering that is not
# alphabetical is explicit and guarded:
#
#   1. tests/security-db-setup.sql creates the minimal Supabase stubs
#      (anon/authenticated/service_role roles, auth schema and auth.users,
#      extensions schema) that plain PostgreSQL does not provide.
#   2. Every supabase/migrations/*.sql file runs in filename (timestamp)
#      order. A migration file that does not start with a 14-digit timestamp
#      fails the run instead of being silently misordered.
#   3. Immediately after the reader-email migration
#      (20261215130520_reader_email_and_story_previews.sql), and before the
#      remaining migrations, the historical interleave runs in its original
#      relative order: supabase/seed.sql, tests/security-db-assertions.sql,
#      then tests/phase1-db-setup.sql. In the old hand-listed CI this block
#      sat between 20261128120000 and 20261217154500 with the reader
#      migration omitted, and phase1 supplied a stub subscribers table. The
#      reader migration belongs chronologically inside that gap and must run
#      before phase1 so the real public.subscribers table exists. If the
#      anchor migration disappears, this script fails rather than skipping
#      the seed and assertions.
#   4. Every supabase/tests/*.sql file runs. Files with a known ordering
#      constraint run first in the order below (autonomous_orchestration
#      documents that it runs after scheduled_agents); any newly discovered
#      test file runs after them in filename order. A known test file going
#      missing fails the run instead of silently shrinking coverage.
#
# Supabase-only services are not stubbed beyond step 1: migrations reference
# pg_cron, pg_net and Vault only inside plpgsql function bodies that CI never
# invokes (the enable/dispatch functions raise unless those services and
# their secrets exist), so plain PostgreSQL with pgvector applies the whole
# chain faithfully. The pgcrypto and vector extensions are created by the
# migrations themselves into the extensions schema from step 1.
#
# Connection modes:
#   CI_DB_CONTAINER=<name>  run psql via `docker exec` in that container
#                           (how CI uses the pgvector/pgvector image).
#   otherwise               run local psql, honouring the usual PG*
#                           environment variables (PGHOST, PGPORT, PGUSER,
#                           PGDATABASE, ...). PGUSER defaults to postgres.
#   --list                  print the ordered plan and exit without a database.
set -euo pipefail

cd "$(dirname "$0")/.."

list_only=0
if [ "${1:-}" = "--list" ]; then
  list_only=1
elif [ $# -gt 0 ]; then
  echo "usage: $0 [--list]" >&2
  exit 2
fi

run_sql() {
  local file="$1"
  shift
  echo "==> $file"
  if [ "$list_only" -eq 1 ]; then
    return 0
  fi
  if [ -n "${CI_DB_CONTAINER:-}" ]; then
    docker exec -i "$CI_DB_CONTAINER" psql -X -U postgres -v ON_ERROR_STOP=1 "$@" < "$file"
  else
    psql -X -U "${PGUSER:-postgres}" -v ON_ERROR_STOP=1 "$@" < "$file"
  fi
}

# Migrations run in a single transaction each, matching how the Supabase
# migration runner applies them. This matters: the journeys catalogue
# migration sets a transaction-local request.jwt.claim.sub for the admin
# editor before publishing, which evaporates under psql autocommit and makes
# its own publish gate reject the update. Seed, assertions and tests keep
# their historical autocommit behaviour (tests open and roll back their own
# transactions).

shopt -s nullglob
migrations=(supabase/migrations/*.sql)
db_tests=(supabase/tests/*.sql)
shopt -u nullglob

if [ "${#migrations[@]}" -eq 0 ]; then
  echo "error: no migrations discovered in supabase/migrations/" >&2
  exit 1
fi
if [ "${#db_tests[@]}" -eq 0 ]; then
  echo "error: no database tests discovered in supabase/tests/" >&2
  exit 1
fi

# Filename order is timestamp order for migrations; make it locale-proof.
IFS=$'\n' migrations=($(printf '%s\n' "${migrations[@]}" | LC_ALL=C sort))
IFS=$'\n' db_tests=($(printf '%s\n' "${db_tests[@]}" | LC_ALL=C sort))
unset IFS

for migration in "${migrations[@]}"; do
  base="$(basename "$migration")"
  if ! [[ "$base" =~ ^[0-9]{14}_.+\.sql$ ]]; then
    echo "error: migration '$migration' does not start with a 14-digit timestamp; refusing to guess its order" >&2
    exit 1
  fi
done

anchor_prefix="20261215130520_"
interleave=(
  supabase/seed.sql
  tests/security-db-assertions.sql
  tests/phase1-db-setup.sql
)
for file in tests/security-db-setup.sql "${interleave[@]}"; do
  if [ ! -f "$file" ]; then
    echo "error: required interleave file '$file' is missing" >&2
    exit 1
  fi
done

run_sql tests/security-db-setup.sql

anchor_seen=0
for migration in "${migrations[@]}"; do
  run_sql "$migration" --single-transaction
  if [[ "$(basename "$migration")" == "$anchor_prefix"* ]]; then
    anchor_seen=1
    for file in "${interleave[@]}"; do
      run_sql "$file"
    done
  fi
done

if [ "$anchor_seen" -ne 1 ]; then
  echo "error: anchor migration ${anchor_prefix}* not found; seed/assertions interleave would be skipped" >&2
  exit 1
fi

# Known ordering constraints first, then any newly discovered tests.
preferred_tests=(
  supabase/tests/owner_inbox.sql
  supabase/tests/owner_priorities.sql
  supabase/tests/agent_release_safety.sql
  supabase/tests/scheduled_agents.sql
  supabase/tests/autonomous_orchestration.sql
  supabase/tests/journeys_catalogue.sql
)

ordered_tests=()
for file in "${preferred_tests[@]}"; do
  found=0
  for discovered in "${db_tests[@]}"; do
    if [ "$discovered" = "$file" ]; then
      found=1
      break
    fi
  done
  if [ "$found" -ne 1 ]; then
    echo "error: known database test '$file' is missing; refusing to shrink coverage silently" >&2
    exit 1
  fi
  ordered_tests+=("$file")
done
for discovered in "${db_tests[@]}"; do
  known=0
  for file in "${preferred_tests[@]}"; do
    if [ "$discovered" = "$file" ]; then
      known=1
      break
    fi
  done
  if [ "$known" -ne 1 ]; then
    ordered_tests+=("$discovered")
  fi
done

for file in "${ordered_tests[@]}"; do
  run_sql "$file"
done

echo "Database chain complete: ${#migrations[@]} migrations, $(( ${#interleave[@]} + 1 )) setup/seed/assertion files, ${#ordered_tests[@]} database tests."
