-- A visit, call or demo counts towards targets only with proof attached. What was logged before this rule keeps counting.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''visit''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''visit''::text, ');
  end if;
end $$;
alter table visit add column if not exists needs_proof boolean not null default false;
alter table visit alter column needs_proof set default true;
