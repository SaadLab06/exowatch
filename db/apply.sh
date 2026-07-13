#!/usr/bin/env bash
# ExoWatch — apply pending migrations in order, recording each in schema_migrations.
# Zero-runtime: just bash + psql. Idempotent — already-applied migrations are skipped.
#
# Usage:
#   DATABASE_URL=postgres://user:pass@host:5432/exowatch ./db/apply.sh
# or rely on libpq env vars (PGHOST, PGUSER, PGPASSWORD, PGDATABASE).
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="$DIR/migrations"

PSQL=(psql -v ON_ERROR_STOP=1 -X -q)
if [[ -n "${DATABASE_URL:-}" ]]; then
  PSQL+=("$DATABASE_URL")
fi

# Ensure the tracking table exists before we query it.
"${PSQL[@]}" -c "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());"

applied="$("${PSQL[@]}" -t -A -c "SELECT version FROM schema_migrations;")"

for file in "$MIGRATIONS_DIR"/*.sql; do
  version="$(basename "$file" .sql)"
  if grep -qx "$version" <<<"$applied"; then
    echo "skip   $version (already applied)"
    continue
  fi
  echo "apply  $version"
  # Each migration records itself via INSERT ... ON CONFLICT, so this is safe.
  "${PSQL[@]}" -f "$file"
done

echo "done. applied migrations:"
"${PSQL[@]}" -c "SELECT version, applied_at FROM schema_migrations ORDER BY version;"
