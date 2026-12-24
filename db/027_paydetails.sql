-- Bank and payroll details people enter themselves. Account number, PAN and UAN are sealed with HQ's file key.
-- The first entry counts at once; any change waits until Finance approves it.
create table pay_detail (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person(id),
  sealed text not null,
  holder text not null,
  bank_name text not null,
  ifsc text not null,
  account_last4 text not null,
  pan_last4 text,
  state text not null check (state in ('waiting','current','rejected','replaced','withdrawn')),
  why text,
  sent_at timestamptz not null default hq_now(),
  decided_by uuid references person(id),
  decided_at timestamptz,
  note text
);
create unique index pay_detail_one_current on pay_detail(person_id) where state = 'current';
create unique index pay_detail_one_waiting on pay_detail(person_id) where state = 'waiting';
create index on pay_detail(person_id, sent_at desc);
alter table pay_detail enable row level security;
alter table person_private add column personal_email text;
