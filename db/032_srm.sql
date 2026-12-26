-- School relationship management: fuller sales pipeline with a history, approved proposals, onboarding detail and service delivery.
-- Everything here adds to what exists; no row is removed or rewritten.
alter table school add column if not exists fee_range text check (fee_range in ('Not yet known', 'Below ₹40,000', '₹40,000–₹60,000', '₹60,000–₹80,000', '₹80,000 and above'));
alter table deal add column if not exists hold_reason text;
alter table deal add column if not exists next_time text;
alter table deal add column if not exists spotlight text check (spotlight in ('Not discussed', 'Interested', 'Registered'));
alter table deal drop constraint if exists deal_stage_check;
alter table deal add constraint deal_stage_check check (stage in ('lead', 'qualified', 'demo_scheduled', 'demo', 'proposal_draft', 'proposal', 'negotiation', 'signed', 'on_hold', 'won', 'lost'));
alter table visit add column if not exists follow_up_time text;
alter table visit add column if not exists concerns text;
alter table visit add column if not exists next_step text;
alter table visit drop constraint if exists visit_type_check;
alter table visit add constraint visit_type_check check (type in ('Visit', 'Meeting', 'Demo', 'Call', 'Message', 'WhatsApp', 'Referral'));
alter table task add column if not exists deal_id uuid references deal(id);
create index if not exists task_deal on task(deal_id);

-- Who moved a school to which stage, and when. A trigger writes it, so no screen or job can skip it.
create table deal_stage_log (id bigserial primary key, deal_id uuid not null references deal(id) on delete cascade, from_stage text, to_stage text not null, by_id uuid references person(id), at timestamptz not null default hq_now(), note text not null default '');
create index on deal_stage_log(deal_id, id);
create function deal_stage_mark() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.stage is not distinct from old.stage then return new; end if;
  end if;
  insert into deal_stage_log(deal_id, from_stage, to_stage, by_id, note)
  values (new.id, case when tg_op = 'UPDATE' then old.stage end, new.stage, nullif(current_setting('hq.actor', true), '')::uuid, coalesce(current_setting('hq.note', true), ''));
  return new;
end $$;
insert into deal_stage_log(deal_id, to_stage, at, note) select id, stage, updated_at, 'Stage when history began' from deal;
create trigger deal_stage_history after insert or update of stage on deal for each row execute function deal_stage_mark();

-- A proposal and its programme lines. A discount counts only once Operations has decided it, and never above 30%.
create table proposal (
  id uuid primary key default gen_random_uuid(), key text not null unique, deal_id uuid not null references deal(id), school_id uuid not null references school(id), owner_id uuid not null references person(id),
  stage text not null default 'draft' check (stage in ('draft', 'pending', 'info', 'approved', 'rejected', 'sent', 'accepted', 'withdrawn')),
  version integer not null default 1, rev integer not null default 1, academic_year text not null, terms text not null default '', valid_till date,
  advance bigint not null default 0 check (advance >= 0), gross bigint not null default 0, discount bigint not null default 0, total bigint not null default 0,
  decided_by uuid references person(id), decided_at timestamptz, decision_note text not null default '', sent_at timestamptz,
  sample boolean not null default false, created_at timestamptz not null default hq_now(), updated_at timestamptz not null default hq_now());
create unique index proposal_one_live on proposal(deal_id) where stage <> 'withdrawn';
create table proposal_line (
  id uuid primary key default gen_random_uuid(), proposal_id uuid not null references proposal(id) on delete cascade, pos integer not null, product_id uuid not null references product(id),
  class_from integer not null check (class_from between 0 and 12), class_to integer not null check (class_to between 0 and 12), students integer not null check (students > 0),
  unit_price bigint not null check (unit_price > 0), asked_pct numeric not null check (asked_pct between 0 and 30), ok_pct numeric check (ok_pct between 0 and 30), why text not null default '',
  gross bigint not null, discount bigint not null, net bigint not null, check (class_to >= class_from), unique (proposal_id, product_id));
create table proposal_log (id bigserial primary key, proposal_id uuid not null references proposal(id) on delete cascade, version integer not null, at timestamptz not null default hq_now(), by_id uuid references person(id), action text not null, note text not null default '', snapshot jsonb not null default '{}');
create index on proposal_log(proposal_id, id);

-- Onboarding steps gain priority, what they wait for, why they are late and proof.
alter table launch_step add column if not exists priority text not null default 'Normal' check (priority in ('Normal', 'High', 'Urgent'));
alter table launch_step add column if not exists after integer[] not null default '{}';
alter table launch_step add column if not exists needs_proof boolean not null default false;
alter table launch_step add column if not exists delay_reason text not null default '';
alter table launch_step add column if not exists note text not null default '';

-- Service delivery: templates management can change, and the dated work made from them for each school.
create table delivery_template (
  id uuid primary key default gen_random_uuid(), programme text not null, title text not null, kind text not null, dept text not null,
  start_day integer not null default 0 check (start_day between 0 and 730), every_days integer not null default 0 check (every_days between 0 and 366), times integer not null default 1 check (times between 1 and 52),
  needs_proof boolean not null default true, after_title text not null default '', active boolean not null default true, pos integer not null default 0);
create table delivery (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references school(id), service_id uuid not null references service(id), template_id uuid references delivery_template(id) on delete set null,
  title text not null, kind text not null, dept text not null, owner_id uuid references person(id), planned_on date not null, done_on date,
  stage text not null default 'planned' check (stage in ('planned', 'doing', 'done', 'skipped')), needs_proof boolean not null default true, after_id uuid references delivery(id) on delete set null,
  delay_reason text not null default '', note text not null default '', seq integer not null default 1, sample boolean not null default false, created_at timestamptz not null default hq_now());
create unique index on delivery(service_id, template_id, seq);
create index on delivery(school_id, planned_on);
create index on delivery(owner_id, stage, planned_on);

alter table deal_stage_log enable row level security;
alter table proposal enable row level security;
alter table proposal_line enable row level security;
alter table proposal_log enable row level security;
alter table delivery_template enable row level security;
alter table delivery enable row level security;

do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''agreement''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''agreement''::text, ');
  end if;
end $$;

do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''step''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''step''::text, ');
  end if;
end $$;

do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and d not like '%''delivery''%' then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''delivery''::text, ');
  end if;
end $$;
