-- The school year runs May to April. Each year has its own service calendar, each piece of work keeps a code from year to year, and each year ends in a sign-off.
-- Months are counted from June (0) to April (10); May is -1. Nothing is removed.
alter table delivery_template
  add column year integer check (year between 2024 and 2060),
  add column code text not null default '', add column service text not null default '',
  add column step text not null default 'delivery' check (step in ('delivery','reviews')),
  add column m_from integer check (m_from between -1 and 10), add column m_to integer check (m_to between -1 and 10),
  add column auto text not null default '', add column point text not null default '', add column after_code text not null default '';
create unique index on delivery_template(year, code) where year is not null;
alter table delivery
  add column service text not null default '', add column step text not null default 'delivery' check (step in ('delivery','reviews')),
  add column starts_on date, add column year integer, add column auto text not null default '',
  add column point text not null default '', add column moved boolean not null default false;
create index on delivery(year, step);
create table service_year (
  year integer primary key check (year between 2024 and 2060),
  rev integer not null default 0, applied integer not null default 0,
  changed_at timestamptz not null default hq_now(), changed_by uuid references person(id));
alter table service_year enable row level security;

-- A plan written before the calendar keeps its rows, each under its school year, and the old plan rows retire so the calendar takes their place.
update delivery d set step = case when d.kind in ('Review','Feedback','Report','Renewal') then 'reviews' else 'delivery' end,
  year = (extract(year from coalesce(s.starts_on, d.planned_on))::int + (extract(month from coalesce(s.starts_on, d.planned_on))::int = 12)::int) from service s where s.id = d.service_id;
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
