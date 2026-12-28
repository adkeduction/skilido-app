-- A person's own routine, working hours, reminders and alert choices. Adds only.
alter table responsibility add column own boolean not null default false, add column at_time time, add column days smallint[], add column remind boolean not null default false;
create table person_pref (person_id uuid primary key references person(id), work jsonb not null default '{}', alerts jsonb not null default '{}', dept jsonb not null default '{}', updated_at timestamptz not null default hq_now());
create table reminder (id uuid primary key default gen_random_uuid(), person_id uuid not null references person(id), text text not null check (length(text) between 1 and 200), due_at timestamptz not null, repeat text not null default 'none' check (repeat in ('none','day','week','month')), href text, done_at timestamptz, created_at timestamptz not null default hq_now(),
  month_day smallint);   -- the day first chosen, so a monthly reminder on the 31st returns to the 31st after a short month
create index on reminder(due_at) where done_at is null;
create index on reminder(person_id);
alter table person_pref enable row level security;
alter table reminder enable row level security;
