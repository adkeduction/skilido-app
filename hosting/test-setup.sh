#!/bin/bash
# Run once, by the owner. Makes the demo area (hq_demo) with its own login, fills it with invented records, and sets the
# test server's keys and passcode. It creates nothing outside hq_demo and prints no key.
#   bash hosting/test-setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
REF=qpcdaelthbydyldpetrx ENV=data/test.env SQL=data/test-sql
umask 077; mkdir -p data "$SQL"; TMP=$(mktemp -d); trap 'rm -rf "$TMP"; git checkout -q -- hosting/supabase/.temp 2>/dev/null || true' EXIT
run() { (cd hosting && supabase db query --remote=$REF --yes -f "$1") > "$TMP/out" 2>&1 || { echo "Database step failed:"; grep -oE '"message":"[^"]{0,200}' "$TMP/out" | head -3; exit 1; }; }
# the demo area must be absent, or be one this script made before
echo "select 1/(case when not exists(select 1 from pg_namespace where nspname='hq_demo' and pg_get_userbyid(nspowner)<>'hq_demo_app') then 1 else 0 end)" > "$TMP/free.sql"
(cd hosting && supabase db query --remote=$REF --read-only -f "$TMP/free.sql") > /dev/null 2>&1 || { echo "An hq_demo area made by someone else exists, or the database can't be reached. Nothing changed."; exit 1; }
[ -f "$ENV" ] || printf 'HQ_DEMO_DB_PASSWORD=%s\nHQ_DEMO_FILE_KEY=%s\nHQ_DEMO_RELAY_KEY=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > "$ENV"
set -a; . "./$ENV"; set +a
echo "1/5 Making invented records"; rm -f "$SQL"/*.sql; HQ_SCHEMA=hq_demo HQ_ROLE=hq_demo_app HQ_FILE_KEY="$HQ_DEMO_FILE_KEY" node hosting/sample-sql.mts "$SQL"
cat > "$TMP/role.sql" <<SQL
begin;
do \$\$ begin if not exists (select 1 from pg_roles where rolname='hq_demo_app') then create role hq_demo_app login password '$HQ_DEMO_DB_PASSWORD' connection limit 8; else alter role hq_demo_app password '$HQ_DEMO_DB_PASSWORD'; end if; end \$\$;
grant hq_demo_app to postgres;
create schema if not exists hq_demo authorization hq_demo_app;
revoke all on schema hq_demo from public;
alter role hq_demo_app set search_path = hq_demo, extensions;
grant usage on schema extensions to hq_demo_app;
commit;
SQL
echo "2/5 Making the demo area and its login"; run "$TMP/role.sql"
echo "3/5 Loading the invented records (a few minutes)"
echo "select 1/(case when to_regclass('hq_demo.migration') is null then 1 else 0 end)" > "$TMP/empty.sql"
if (cd hosting && supabase db query --remote=$REF --read-only -f "$TMP/empty.sql") > /dev/null 2>&1; then run "$PWD/$SQL/1-tables.sql"; fi
for f in "$PWD/$SQL"/2-rows-*.sql "$PWD/$SQL/3-check.sql"; do echo "  $(basename "$f")"; run "$f"; done
echo "4/5 Setting the test server's keys"; supabase secrets set --env-file "$ENV" --project-ref $REF > /dev/null
printf '%s' "$HQ_DEMO_RELAY_KEY" | npx wrangler secret put RELAY_KEY -c hosting/wrangler.test.jsonc > /dev/null
echo "5/5 Choose a passcode for test.skilido.com (8 characters or more), and type it at the prompt below."
npx wrangler secret put PASSCODE -c hosting/wrangler.test.jsonc
echo "Done."
