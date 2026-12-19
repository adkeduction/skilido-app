-- People, access, requests, responsibilities, KPIs, audit.
create function hq_now() returns timestamptz language sql stable as $$ select coalesce(nullif(current_setting('hq.now', true), '')::timestamptz, now()) $$;
create table person (
  id uuid primary key default gen_random_uuid(), username text not null unique check (username = lower(username)), name text not null, email text, title text not null default '',
  depts text[] not null default '{}', manager_id uuid references person(id), status text not null default 'active' check (status in ('active','left')),
  pass_hash text, invite_hash text, invite_until timestamptz, left_on date, joined_on date, created_at timestamptz not null default hq_now(), sample boolean not null default false);
create unique index on person(lower(email)) where status = 'active' and email is not null;
create index on person(manager_id);
create table department (code text primary key, name text not null, about text not null default '', head_id uuid references person(id), pos int not null);
create table person_private (person_id uuid primary key references person(id), salary_month bigint check (salary_month >= 0), tax_month bigint not null default 0 check (tax_month >= 0), born_on date, phone text, address text, emergency text, pan_last4 text, bank_last4 text);
create table signin (hash text primary key, person_id uuid not null references person(id), created_at timestamptz not null default hq_now(), seen_at timestamptz not null default hq_now(), until timestamptz not null);
create index on signin(person_id);
create table audit (id bigserial primary key, at timestamptz not null default hq_now(), actor_id uuid references person(id), action text not null, kind text, record_id uuid, label text, detail jsonb);
create index on audit(record_id, id desc); create index on audit(actor_id, id desc); create index on audit(at desc);
create function refuse_change() returns trigger language plpgsql as $$ begin raise exception '% rows can''t be changed or deleted', tg_table_name; end $$;
create trigger audit_kept before truncate on audit for each statement execute function refuse_change();
create trigger audit_fixed before update or delete on audit for each row execute function refuse_change();
create table note (id uuid primary key default gen_random_uuid(), kind text not null, record_id uuid not null, author_id uuid not null references person(id), body text not null, at timestamptz not null default hq_now());
create index on note(record_id, at);
create table notification (id uuid primary key default gen_random_uuid(), person_id uuid not null references person(id), text text not null, detail text not null default '', href text not null default '/', level text not null default 'info' check (level in ('info','act','warn')), dedupe text unique, at timestamptz not null default hq_now(), read_at timestamptz);
create index on notification(person_id, read_at, at desc);
create table counter (name text primary key, n bigint not null);
create table setting (key text primary key, value jsonb not null);
create table responsibility (id uuid primary key default gen_random_uuid(), person_id uuid references person(id), dept text not null, cadence text not null check (cadence in ('day','week','month','quarter','year')), text text not null, href text, pos int not null default 0);
create table responsibility_done (responsibility_id uuid not null references responsibility(id) on delete cascade, period text not null, by_id uuid not null references person(id), at timestamptz not null default hq_now(), primary key (responsibility_id, period));
create table kpi (id uuid primary key default gen_random_uuid(), person_id uuid not null references person(id), metric text not null, period text not null check (period in ('week','month','quarter','year')), target numeric not null check (target > 0), set_by uuid not null references person(id), created_at timestamptz not null default hq_now(), ended_at timestamptz, sample boolean not null default false);
create unique index on kpi(person_id, metric, period) where ended_at is null;
create table kpi_history (kpi_id uuid not null references kpi(id), period text not null, target numeric not null, actual numeric not null, primary key (kpi_id, period));
create table request (id uuid primary key default gen_random_uuid(), key text not null unique, type text not null check (type in ('leave','expense','purchase','help')), title text not null, detail text not null default '', amount bigint check (amount > 0), account text, school_id uuid, from_on date, to_on date, leave_type text check (leave_type in ('Casual','Sick','Unpaid')), for_dept text, receipt_link text,
  requester_id uuid not null references person(id), stage text not null default 'waiting' check (stage in ('waiting','approved','rejected','withdrawn','paid','done')), created_at timestamptz not null default hq_now(), decided_at timestamptz, sample boolean not null default false,
  check (type <> 'leave' or (from_on is not null and to_on >= from_on and leave_type is not null)), check (type not in ('expense','purchase') or amount is not null), check (type <> 'help' or for_dept is not null));
create index on request(requester_id); create index on request(stage);
create table request_step (request_id uuid not null references request(id), seq int not null, approver_id uuid not null references person(id), decision text check (decision in ('approved','rejected')), note text not null default '', at timestamptz, primary key (request_id, seq));
create index on request_step(approver_id) where decision is null;
create table attendance (person_id uuid not null references person(id), on_date date not null, status text not null check (status in ('present','remote','leave','half')), in_at timestamptz, out_at timestamptz, primary key (person_id, on_date));
create table job_run (name text not null, key text not null, at timestamptz not null default hq_now(), primary key (name, key));
create table mail (id uuid primary key default gen_random_uuid(), to_addr text not null, subject text not null, body text not null, invoice_id uuid, by_id uuid references person(id), status text not null default 'waiting' check (status in ('waiting','sent','failed')), error text, at timestamptz not null default hq_now());
