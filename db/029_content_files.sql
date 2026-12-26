-- The files of a content piece: every upload is a numbered version, and earlier ones stay.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''content''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''content''::text, ');
  end if;
end $$;
alter table file add column if not exists ver integer;
alter table file add column if not exists note text not null default '';
alter table content drop constraint if exists content_type_check;
alter table content add constraint content_type_check check (type in ('Curriculum', 'Module', 'Lesson plan', 'Workshop', 'Book', 'Kit', 'Lesson', 'Video', 'Assessment'));
