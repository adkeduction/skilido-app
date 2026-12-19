-- Only the HQ server may touch these tables. On hosts that expose tables over the web (Supabase does), this closes that door:
-- row security is on and no policy exists, so every other database role sees nothing.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = current_schema() loop execute format('alter table %I.%I enable row level security', current_schema(), t.tablename); end loop;
end $$;
