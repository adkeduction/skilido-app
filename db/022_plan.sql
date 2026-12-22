-- Work plans (docs/HR-FINANCE-OPS.md): each department's calendar, plan import, deadline extensions, KPI proposals and KPI weights.
-- Additive and safe to run more than once. Nothing here changes a record that already exists, and a KPI is still set only through the kpi table by the existing rules.

-- one upload of a monthly plan; undone as a whole while none of its entries has moved on
create table if not exists plan_batch (
  id uuid primary key default gen_random_uuid(),
  dept text not null references department(code),
  month text not null,
  file_name text not null default '',
  layout text not null default '',
  n int not null default 0,
  by_id uuid not null references person(id),
  at timestamptz not null default hq_now(),
  undone_at timestamptz,
  undone_by uuid references person(id),
  sample boolean not null default false
);

-- a planned piece of work. A repeating one is kept once (repeat <> 'none') and its days are rows that point back to it (parent_id).
create table if not exists plan_entry (
  id uuid primary key default gen_random_uuid(),
  dept text not null references department(code),
  title text not null,
  kind text not null default 'task' check (kind in ('task','milestone','meeting','training','deadline','activity','kpi')),
  on_date date not null,
  to_date date,
  due_on date not null,
  at_time text check (at_time is null or at_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  owners uuid[] not null default '{}',
  shared boolean not null default false,
  repeat text not null default 'none' check (repeat in ('none','daily','weekly','monthly')),
  repeat_until date,
  parent_id uuid references plan_entry(id) on delete cascade,
  target numeric check (target is null or target > 0),
  unit text not null default '',
  actual numeric,
  metric text,
  needs_evidence boolean not null default false,
  state text not null default 'planned' check (state in ('planned','doing','done','missed','cancelled')),
  done_at timestamptz,
  done_by uuid references person(id),
  evidence_link text,
  notes text not null default '',
  batch_id uuid references plan_batch(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  sample boolean not null default false,
  check (to_date is null or to_date >= on_date),
  check (repeat = 'none' or repeat_until is not null)
);
create index if not exists plan_entry_dept_due on plan_entry(dept, due_on);
create index if not exists plan_entry_owners on plan_entry using gin(owners);
create index if not exists plan_entry_batch on plan_entry(batch_id);
create unique index if not exists plan_entry_day on plan_entry(parent_id, on_date) where parent_id is not null;

-- a later deadline is asked for and decided as its own row: the department head decides, the CEO for work tied to a KPI
create table if not exists plan_extension (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references plan_entry(id) on delete cascade,
  old_due date not null,
  new_due date not null,
  reason text not null,
  asked_by uuid not null references person(id),
  asked_at timestamptz not null default hq_now(),
  by_ceo boolean not null default false,
  state text not null default 'waiting' check (state in ('waiting','approved','rejected')),
  decided_by uuid references person(id),
  decided_at timestamptz,
  note text not null default '',
  check (new_due > old_due)
);
create index if not exists plan_extension_entry on plan_extension(entry_id);
create unique index if not exists plan_extension_one on plan_extension(entry_id) where state = 'waiting';

-- a KPI target someone proposes. It is not a KPI: the CEO approves it (as proposed or changed) and only then is it set, through the existing rule.
create table if not exists plan_kpi_proposal (
  id uuid primary key default gen_random_uuid(),
  dept text not null references department(code),
  person_id uuid not null references person(id),
  metric text not null,
  period text not null default 'month' check (period in ('week','month','quarter','year')),
  target numeric not null check (target > 0),
  was_target numeric,
  note text not null default '',
  entry_id uuid references plan_entry(id) on delete set null,
  batch_id uuid references plan_batch(id),
  proposed_by uuid not null references person(id),
  at timestamptz not null default hq_now(),
  state text not null default 'waiting' check (state in ('waiting','approved','rejected')),
  decided_by uuid references person(id),
  decided_at timestamptz,
  decided_target numeric,
  decided_period text,
  decide_note text not null default '',
  sample boolean not null default false
);
create index if not exists plan_kpi_proposal_state on plan_kpi_proposal(state, at);

-- how much each KPI counts in a person's weighted figure. No row means 1. Only the CEO writes here.
create table if not exists plan_kpi_weight (
  person_id uuid not null references person(id),
  metric text not null,
  period text not null,
  weight numeric not null default 1 check (weight > 0 and weight <= 100),
  allow_over boolean not null default false,
  set_by uuid not null references person(id),
  at timestamptz not null default hq_now(),
  primary key (person_id, metric, period)
);

-- completion evidence hangs off a plan entry. The allowed kinds are read from the live constraint, so kinds other changes add are kept.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and position('''plan''' in d) = 0 then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''plan''::text, ');
  end if;
end $$;

alter table plan_batch enable row level security;
alter table plan_entry enable row level security;
alter table plan_extension enable row level security;
alter table plan_kpi_proposal enable row level security;
alter table plan_kpi_weight enable row level security;
