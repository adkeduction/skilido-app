-- Sales (v2 port, part 4): monthly targets per seller, set by the Head of Sales, and a note on why a deal was lost.
-- Stage weights live in setting 'stage_weights'; until the head changes them HQ uses the starting weights in server/sales2.ts.
alter table deal add column if not exists lost_note text;
create table sales_target (id uuid primary key default gen_random_uuid(), person_id uuid not null references person(id), month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount bigint check (amount >= 0), schools integer check (schools >= 0), set_by uuid not null references person(id), set_at timestamptz not null default hq_now(), sample boolean not null default false,
  unique (person_id, month), check (coalesce(amount, 0) > 0 or coalesce(schools, 0) > 0));
alter table sales_target enable row level security;
