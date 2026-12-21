-- Money out (Finance 360, phase 2): a payment against a bill carries its own proof, so the file hangs off the payment, not the bill.
-- Additive and safe to run again. The allowed kinds are read from the live constraint, so kinds other changes add are kept.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and position('''payment''' in d) = 0 then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''payment''::text, ');
  end if;
end $$;
