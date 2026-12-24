-- Hiring (HR and Finance operations): openings, the candidate pipeline, interviews with private feedback, offers with their negotiation history, and a row for every stage move.
-- Additive and safe to run again. The candidate table keeps every row it had; it gains columns and a longer list of stages.

-- a resume is a file tied to its candidate. The allowed kinds are read from the live constraint, so kinds other changes add are kept.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and position('''candidate''' in d) = 0 then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''candidate''::text, ');
  end if;
end $$;

-- a resume sent through the public form was added by nobody at Skilido, so it counts against nobody's daily allowance
alter table file alter column uploaded_by drop not null;

create table if not exists opening (
  id uuid primary key default gen_random_uuid(), key text not null unique, title text not null, dept text not null references department(code), description text not null default '',
  positions integer not null default 1 check (positions between 1 and 500), state text not null default 'open' check (state in ('open','on_hold','closed','filled')),
  opened_on date not null, filled_on date, token text not null unique, created_by uuid references person(id), created_at timestamptz not null default hq_now(), sample boolean not null default false);
alter table opening enable row level security;

-- stages: the old ids stay ('hired' reads Joined, 'not_selected' reads Rejected), so nothing already recorded changes meaning
alter table candidate drop constraint if exists candidate_stage_check;
alter table candidate add constraint candidate_stage_check check (stage in ('applied', 'screening', 'shortlisted', 'exam', 'interview', 'selected', 'offer', 'accepted', 'hired', 'on_hold', 'not_selected', 'withdrawn'));
alter table candidate add column if not exists opening_id uuid references opening(id);
alter table candidate add column if not exists person_id uuid references person(id);
alter table candidate add column if not exists stage_at timestamptz not null default hq_now();
alter table candidate add column if not exists held_from text;
alter table candidate add column if not exists reason text;
alter table candidate add column if not exists decided_by uuid references person(id);
alter table candidate add column if not exists decided_at timestamptz;
alter table candidate add column if not exists dupe_of uuid references candidate(id);
alter table candidate add column if not exists via text not null default 'hr';
alter table candidate add column if not exists note text;
create index if not exists candidate_opening on candidate(opening_id, stage);
create unique index if not exists candidate_person on candidate(person_id) where person_id is not null;

create table if not exists hire_move (id bigserial primary key, candidate_id uuid not null references candidate(id), from_stage text, to_stage text not null, reason text, by_id uuid references person(id), at timestamptz not null default hq_now());
create index if not exists hire_move_candidate on hire_move(candidate_id, id);
alter table hire_move enable row level security;

create table if not exists hire_interview (
  id uuid primary key default gen_random_uuid(), candidate_id uuid not null references candidate(id), round integer not null default 1, at timestamptz, mode text not null default 'In person' check (mode in ('In person','Video','Phone')),
  place text not null default '', state text not null default 'scheduled' check (state in ('scheduled','done','no_show','cancelled')), created_by uuid references person(id), created_at timestamptz not null default hq_now(), sample boolean not null default false);
create index if not exists hire_interview_candidate on hire_interview(candidate_id, round);
create index if not exists hire_interview_at on hire_interview(state, at);
alter table hire_interview enable row level security;

create table if not exists hire_interviewer (interview_id uuid not null references hire_interview(id) on delete cascade, person_id uuid not null references person(id), primary key (interview_id, person_id));
create index if not exists hire_interviewer_person on hire_interviewer(person_id);
alter table hire_interviewer enable row level security;

-- one per interviewer for each interview. Until submitted_at is set it is that interviewer's own draft and nobody else reads it.
create table if not exists hire_feedback (
  id uuid primary key default gen_random_uuid(), interview_id uuid not null references hire_interview(id) on delete cascade, person_id uuid not null references person(id), ratings jsonb not null default '{}', notes text not null default '',
  recommend text check (recommend in ('yes','no','hold')), submitted_at timestamptz, updated_at timestamptz not null default hq_now(), unique (interview_id, person_id));
alter table hire_feedback enable row level security;

-- every version of an offer is its own row: a change of terms adds a row and the earlier one is kept as it was
create table if not exists hire_offer (
  id uuid primary key default gen_random_uuid(), candidate_id uuid not null references candidate(id), seq integer not null, designation text not null, dept text not null references department(code), joining_on date not null, salary_month bigint not null check (salary_month > 0),
  note text not null default '', state text not null default 'waiting' check (state in ('waiting','returned','approved','sent','accepted','declined','superseded','withdrawn')), drafted_by uuid references person(id), approved_by uuid references person(id), approved_at timestamptz,
  returned_why text, sent_at timestamptz, answered_at timestamptz, letter_id uuid, created_at timestamptz not null default hq_now(), unique (candidate_id, seq));
alter table hire_offer enable row level security;

-- the public application form: one row per try, so one address or one opening can't be flooded. The address is kept only as a hash, and the daily follow-ups delete rows after two days.
create table if not exists hire_apply_log (id bigserial primary key, ip text not null, opening_id uuid, size integer not null default 0, at timestamptz not null default now());
create index if not exists hire_apply_log_ip on hire_apply_log(ip, at);
create index if not exists hire_apply_log_opening on hire_apply_log(opening_id, at);
alter table hire_apply_log enable row level security;

-- candidates recorded before interviews had their own rows: the interviewer and date move to an interview, so nobody reads a candidate through the old column
insert into hire_interview(candidate_id, round, at, state, created_at)
  select c.id, 1, (c.interview_on::text || ' 10:00:00+05:30')::timestamptz, case when c.stage in ('applied','screening','interview') then 'scheduled' else 'done' end, c.created_at from candidate c
  where c.interviewer_id is not null and not exists (select 1 from hire_interview i where i.candidate_id = c.id);
insert into hire_interviewer(interview_id, person_id) select i.id, c.interviewer_id from hire_interview i join candidate c on c.id = i.candidate_id where c.interviewer_id is not null on conflict do nothing;
update candidate set interviewer_id = null where interviewer_id is not null;
