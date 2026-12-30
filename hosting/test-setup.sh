#!/bin/bash
# Run once, by the owner. Makes the demo area (hq_demo) with its own login, fills it with invented records, and sets the
# test server's keys and passcode. It creates nothing outside hq_demo and prints no key.
#   bash hosting/test-setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
REF=qpcdaelthbydyldpetrx ENV=data/test.env SQL=data/test-sql
umask 077; mkdir -p data "$SQL"; TMP=$(mktemp -d); trap 'rm -rf "$TMP"; git checkout -q -- hosting/supabase/.temp 2>/dev/null || true' EXIT
run() { (cd hosting && supabase db query --agent no --remote=$REF --yes -f "$1") > "$TMP/out" 2>&1 || { echo "Database step failed:"; grep -oE 'ERROR:.{0,160}' "$TMP/out" | sed 's/\\n.*//' | head -3; exit 1; }; }
has() { echo "select 1/(case when $1 then 1 else 0 end)" > "$TMP/q.sql"; (cd hosting && supabase db query --agent no --remote=$REF --read-only -f "$TMP/q.sql") > /dev/null 2>&1; }
npx wrangler whoami > /dev/null 2>&1 || { echo "Sign in to Cloudflare first (npx wrangler login). Nothing changed."; exit 1; }
# the demo area must be absent, or be one this script made before
echo "select 1/(case when not exists(select 1 from pg_namespace where nspname='hq_demo' and pg_get_userbyid(nspowner)<>'hq_demo_app') then 1 else 0 end)" > "$TMP/free.sql"
(cd hosting && supabase db query --remote=$REF --read-only -f "$TMP/free.sql") > /dev/null 2>&1 || { echo "An hq_demo area made by someone else exists, or the database can't be reached. Nothing changed."; exit 1; }
[ -f "$ENV" ] || printf 'HQ_DEMO_DB_PASSWORD=%s\nHQ_DEMO_FILE_KEY=%s\nHQ_DEMO_RELAY_KEY=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > "$ENV"
set -a; . "./$ENV"; set +a
if has "coalesce(obj_description(to_regnamespace('hq_demo')),'')='loaded'"; then echo "1-3/5 The demo records are already loaded."
else
# the records are made once and kept, so that running this again after a failure loads the same ones
if [ -f "$SQL/3-check.sql" ]; then echo "1/5 Using the invented records made earlier"; else echo "1/5 Making invented records"; rm -f "$SQL"/*.sql; HQ_FROM=../skilido-hq/data/backups/cutover-hq HQ_OLD_FILE_KEY="$(cat ../skilido-hq/data/hosted.key)" HQ_SCHEMA=hq_demo HQ_ROLE=hq_demo_app HQ_FILE_KEY="$HQ_DEMO_FILE_KEY" node hosting/sample-sql.mts "$SQL"; fi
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
if has "to_regclass('hq_demo.migration') is null"; then run "$PWD/$SQL/1-tables.sql"; fi
for f in "$PWD/$SQL"/2-rows-*.sql "$PWD/$SQL/3-check.sql"; do echo "  $(basename "$f")"; run "$f"; done
echo "comment on schema hq_demo is 'loaded'" > "$TMP/done.sql"; run "$TMP/done.sql"
fi
echo "4/5 Setting the test server's keys"; supabase secrets set --yes --env-file "$ENV" --remote=$REF > /dev/null
printf '%s' "$HQ_DEMO_RELAY_KEY" | npx wrangler secret put RELAY_KEY -c hosting/wrangler.test.jsonc > /dev/null
echo "5/5 Setting the passcode"
# long and random, so it can't be guessed; kept in its own file, which is never sent to Supabase
[ -f data/test-passcode.txt ] || openssl rand -hex 8 | sed 's/..../&-/g; s/-$//' | tr -d '\n' > data/test-passcode.txt
npx wrangler secret put PASSCODE -c hosting/wrangler.test.jsonc < data/test-passcode.txt > /dev/null
echo "Done. Open https://test.skilido.com, type any name, and use the passcode in data/test-passcode.txt"
