-- Operations (v2 port, part 4): issues that escalate when left open, a compliance register with evidence and renewals, and an outcome and follow-up on school visits.
-- Safe on a database that already has these from 002 (a new one) and on one that doesn't (an older one). It adds; it never removes or rewrites a record.
alter table issue add column if not exists escalated_to text, add column if not exists escalated_on date;
alter table opsvisit add column if not exists outcome text check (outcome in ('All well', 'Follow-up needed', 'Concern raised')), add column if not exists followed_up_on date;
create table if not exists compliance (
  id uuid primary key default gen_random_uuid(), key text not null unique, stage text not null default 'to_do' check (stage in ('to_do', 'in_progress', 'overdue', 'done')), owner_id uuid references person(id), created_by uuid references person(id), created_at timestamptz not null default hq_now(), updated_at timestamptz not null default hq_now(), closed_at timestamptz, rev integer not null default 1, sample boolean not null default false,
  item text not null, school_id uuid references school(id), requirement text, due_on date not null, renew_months integer check (renew_months >= 1 and renew_months <= 120), evidence text, prev_id uuid references compliance(id));
create index if not exists compliance_owner_id_idx on compliance(owner_id); create index if not exists compliance_stage_due_on_idx on compliance(stage, due_on); create index if not exists compliance_created_at_idx on compliance(created_at desc);
create index if not exists compliance_school_id_idx on compliance(school_id); create index if not exists compliance_prev_id_idx on compliance(prev_id);
-- one renewal per finished item, however many times it is marked done
create unique index if not exists compliance_one_renewal on compliance(prev_id) where prev_id is not null;
alter table compliance enable row level security;
-- evidence files hang off a compliance item. The allowed kinds are read from the live constraint, so kinds other changes add are kept.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and position('''compliance''' in d) = 0 then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''compliance''::text, ');
  end if;
end $$;
