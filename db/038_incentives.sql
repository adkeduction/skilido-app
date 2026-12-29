-- Sales incentives: what Finance approved, what each school payment earned, and what was paid out. Adds only.
create table incentive (
  id uuid primary key default gen_random_uuid(), deal_id uuid not null unique references deal(id), school_id uuid not null references school(id), person_id uuid not null references person(id),
  value bigint not null check (value > 0), rate numeric not null check (rate > 0 and rate <= 100),   -- value: the confirmed deal value, before GST
  stage text not null default 'approved' check (stage in ('approved','refused')), note text not null default '',
  decided_by uuid references person(id), decided_at timestamptz not null default hq_now(), sample boolean not null default false);
create index on incentive(person_id);
create table incentive_payout (
  id uuid primary key default gen_random_uuid(), person_id uuid not null references person(id), on_date date not null, gross bigint not null check (gross > 0), tds bigint not null default 0 check (tds >= 0 and tds < gross),
  reference text not null, journal_id uuid not null references journal(id), by_id uuid references person(id), at timestamptz not null default hq_now(), sample boolean not null default false);
create unique index on incentive_payout(lower(reference));
-- One line for each school payment counted. receipt_id is unique, so a payment can never earn twice. A line without a receipt is a correction after Finance changed the deal value.
create table incentive_line (
  id bigserial primary key, incentive_id uuid not null references incentive(id), receipt_id uuid unique references receipt(id), base bigint not null default 0, amount bigint not null,
  earned_on date not null, due_on date not null, payout_id uuid references incentive_payout(id), note text not null default '', at timestamptz not null default hq_now());
create index on incentive_line(incentive_id);
create index on incentive_line(due_on) where payout_id is null;
alter table incentive enable row level security;
alter table incentive_payout enable row level security;
alter table incentive_line enable row level security;
insert into account(code,name,type,behaves,direct) values ('6050','Sales incentives','expense','variable',false) on conflict do nothing;
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''incentive''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''incentive''::text, ');
  end if;
end $$;
