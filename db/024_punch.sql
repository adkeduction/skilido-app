-- Punch in and out from HQ: the photo and place of each punch, the late rule in pay, and HQ as where attendance is marked.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''punch''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''punch''::text, ');
  end if;
end $$;

-- One line for every punch, never changed: what was recorded, from where, and who entered it.
create table punch (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person(id),
  on_date date not null,
  kind text not null check (kind in ('in','out')),
  at timestamptz not null,
  lat double precision, lng double precision, accuracy_m int, distance_m int,
  place text not null default 'unknown' check (place in ('office','away','unknown')),
  file_id uuid references file(id),
  source text not null default 'self' check (source in ('self','hr')),
  by_id uuid references person(id),
  reason text not null default '',
  created_at timestamptz not null default hq_now(),
  sample boolean not null default false
);
create index on punch(person_id, on_date);
create index on punch(on_date);

alter table payslip add column late_marks int not null default 0, add column late_days numeric not null default 0, add column late_cut bigint not null default 0;

insert into setting(key, value) select 'attendance_source', '"hq"'::jsonb where exists (select 1 from setting) on conflict (key) do update set value = excluded.value;
insert into setting(key, value) select 'work_day', '{"start":"09:30","end":"18:00","grace":5}'::jsonb where exists (select 1 from setting) on conflict (key) do update set value = excluded.value;

-- like every other table: only the database owner reads it
alter table punch enable row level security;

-- documents carry no sample wording: only the placeholder company details that the sample workspace wrote are replaced, never anything typed since
update setting set value = value || '{"name":"Skilido"}'::jsonb where key='company' and value->>'name'='Skilido (sample)';
update setting set value = value || '{"address":""}'::jsonb where key='company' and value->>'address'='Sample address, Hyderabad';
update setting set value = value || '{"email":""}'::jsonb where key='company' and value->>'email'='accounts@example.com';
update setting set value = value || '{"bank":""}'::jsonb where key='company' and value->>'bank'='Sample Bank, account ending 0000';
update setting set value = value || '{"prefix":"SK"}'::jsonb where key='company' and value->>'prefix'='SAMPLE';
