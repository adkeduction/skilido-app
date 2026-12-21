-- Tax (Finance 360, phase 3): challans and acknowledgements hang off a statutory filing. This adds one kind of file and changes no record.
-- The allowed kinds are read from the live constraint, so kinds other changes add are kept. Safe to run more than once.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and position('''filing''' in d) = 0 then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''filing''::text, ');
  end if;
end $$;
