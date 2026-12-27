-- The school year from the services and implementation calendar: plan rows gain the months they belong to, and each year ends in a sign-off.
-- Months are counted from June (0) to April (10); May is -1, and December to April before the year starts is -6 to -2. Nothing is removed.
alter table delivery_template add column lane text not null default '', add column service integer not null default 0 check (service between 0 and 12),
  add column m_from integer check (m_from between -6 and 10), add column m_to integer check (m_to between -6 and 10), add column auto text not null default '';
alter table delivery add column lane text not null default '', add column service integer not null default 0, add column starts_on date, add column year integer, add column auto text not null default '';
create index on delivery(year, lane);

-- A plan written before the calendar keeps its rows, each under its school year, and the old plan rows retire so the calendar takes their place.
update delivery d set lane = 'other', year = (extract(year from coalesce(s.starts_on, d.planned_on))::int + (extract(month from coalesce(s.starts_on, d.planned_on))::int = 12)::int) from service s where s.id = d.service_id;
update delivery_template set active = false;
-- One piece of work per service, school year and month, so a service that runs a second year can be planned again.
drop index if exists delivery_service_id_template_id_seq_idx;
create unique index on delivery(service_id, template_id, year, seq);

create table year_signoff (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references school(id), year integer not null check (year between 2024 and 2060),
  checks jsonb not null default '{}', owner_name text not null default '', principal_name text not null default '', skilido_name text not null default '',
  signed_on date, by_id uuid references person(id), updated_at timestamptz not null default hq_now(), sample boolean not null default false, unique (school_id, year));
alter table year_signoff enable row level security;

-- Learning and Development is LND everywhere else; the old plan rows said LD, which belongs to nobody.
update delivery_template set dept = 'LND' where dept = 'LD';
update delivery set dept = 'LND' where dept = 'LD';

do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''signoff''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''signoff''::text, ');
  end if;
end $$;
