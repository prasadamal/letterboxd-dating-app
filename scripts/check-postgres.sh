#!/usr/bin/env bash
# Runs scripts/test-auth-functions.sh on a throwaway Postgres server that is deleted afterwards.
# No other database on this computer is touched. Exits 77 when Postgres isn't installed here.
set -euo pipefail
cd "$(dirname "$0")/.."
bin=$(dirname "$(command -v initdb || ls -d /usr/lib/postgresql/*/bin/initdb /opt/homebrew/opt/postgresql*/bin/initdb 2>/dev/null | sort -V | tail -1)")
[[ -x "$bin/initdb" ]] || exit 77
# Postgres refuses to run as root, so use its own account there.
if [[ $EUID -eq 0 ]]; then as=(sudo -u postgres); else as=(); fi
dir=$(${as[@]+"${as[@]}"} mktemp -d /tmp/pgcheck.XXXXXX)
trap '${as[@]+"${as[@]}"} "$bin/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
cd /tmp
${as[@]+"${as[@]}"} "$bin/initdb" -D "$dir/data" -A trust -U postgres >/dev/null
${as[@]+"${as[@]}"} "$bin/pg_ctl" -D "$dir/data" -o "-k $dir -c listen_addresses=" -l "$dir/log" -w start >/dev/null
cd - >/dev/null
PGUSER=postgres PGHOST=$dir ./scripts/test-auth-functions.sh
