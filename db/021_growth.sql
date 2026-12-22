-- Growth: reviews with evidence, training with skills and plans, concerns (docs/HR-FINANCE-OPS.md).
-- Additive and safe to run again. Reviews and trainings that already exist stay as they are and open in the new screens.

-- reviews: the same record as before, with its type, the period the evidence is read for, and a discussion step before it closes
alter table review add column if not exists type text, add column if not exists from_on date, add column if not exists to_on date, add column if not exists meet_on date, add column if not exists meet_notes text;
update review set type = 'Quarterly' where type is null;
alter table review drop constraint if exists review_stage_check, drop constraint if exists review_type_check;
alter table review add constraint review_stage_check check (stage in ('self_view', 'head_view', 'discussion', 'shared')), add constraint review_type_check check (type in ('Quarterly', 'Probation', 'Monthly', 'Annual'));

create table if not exists review_cycle (id uuid primary key default gen_random_uuid(), key text not null unique, title text not null, type text not null check (type in ('Quarterly', 'Probation', 'Monthly', 'Annual')), period text not null, from_on date not null, to_on date not null, due_on date,
  created_by uuid references person(id), created_at timestamptz not null default hq_now(), sample boolean not null default false, check (to_on >= from_on));
alter table review add column if not exists cycle_id uuid references review_cycle(id), add column if not exists reviewer_id uuid references person(id);
create index if not exists review_person on review(person_id);
-- a rating is the writer's own judgement of one named criterion, and always carries its reason
create table if not exists review_rating (review_id uuid not null references review(id), side text not null check (side in ('self', 'manager')), criterion text not null, rating int not null check (rating between 1 and 5), note text not null check (btrim(note) <> ''), primary key (review_id, side, criterion));
create table if not exists review_outcome (review_id uuid primary key references review(id), recommendation text not null check (recommendation in ('none', 'confirm_probation', 'extend_probation', 'training', 'pip', 'increment', 'promotion')), note text not null default '', proposal_id uuid, by_id uuid references person(id), at timestamptz not null default hq_now());
-- a recommendation changes nothing by itself: it waits here for the person who may decide it (the CEO for pay and promotion)
create table if not exists growth_proposal (id uuid primary key default gen_random_uuid(), key text not null unique, kind text not null check (kind in ('increment', 'promotion', 'confirm_probation', 'extend_probation', 'training', 'pip')), person_id uuid not null references person(id), review_id uuid references review(id), note text not null default '',
  salary_month bigint check (salary_month > 0), new_title text, effective_on date, was_salary_month bigint, applied_at timestamptz, stage text not null default 'waiting' check (stage in ('waiting', 'approved', 'declined')), raised_by uuid references person(id), decided_by uuid references person(id), decided_at timestamptz, decision_note text not null default '', letter_id uuid,
  created_at timestamptz not null default hq_now(), sample boolean not null default false);
create index if not exists growth_proposal_open on growth_proposal(stage, kind);
create table if not exists probation (person_id uuid primary key references person(id), till date not null, state text not null default 'on' check (state in ('on', 'confirmed')), confirmed_on date, updated_by uuid references person(id), updated_at timestamptz not null default hq_now());

-- training: the catalogue, and one row in `course` for each person it is given to
alter table course add column if not exists skill text, add column if not exists mandatory boolean, add column if not exists evidence_link text, add column if not exists result text;
create table if not exists training (id uuid primary key default gen_random_uuid(), key text not null unique, title text not null, provider text not null default '', skill text not null default '', mandatory boolean not null default false, about text not null default '', link text, active boolean not null default true,
  created_by uuid references person(id), created_at timestamptz not null default hq_now(), sample boolean not null default false);
alter table course add column if not exists training_id uuid references training(id);
create index if not exists course_person on course(person_id);
create table if not exists skill_level (person_id uuid not null references person(id), skill text not null, level int not null check (level between 1 and 4), note text not null default '', set_by uuid not null references person(id), set_on date not null, primary key (person_id, skill));
-- development plans and improvement plans share a shape; who may open an improvement plan is decided in growth.ts
create table if not exists dev_plan (id uuid primary key default gen_random_uuid(), key text not null unique, type text not null check (type in ('idp', 'pip')), person_id uuid not null references person(id), title text not null, goals text not null default '', expectations text not null default '', start_on date not null, end_on date, outcome text check (outcome in ('met', 'extended', 'not_met', 'done', 'dropped')), outcome_note text not null default '',
  stage text not null default 'open' check (stage in ('open', 'closed')), proposal_id uuid references growth_proposal(id), created_by uuid references person(id), created_at timestamptz not null default hq_now(), closed_at timestamptz, sample boolean not null default false, check (end_on is null or end_on >= start_on));
create index if not exists dev_plan_person on dev_plan(person_id);
create table if not exists dev_plan_item (id uuid primary key default gen_random_uuid(), plan_id uuid not null references dev_plan(id), kind text not null check (kind in ('action', 'checkin')), text text not null default '', due_on date, done_at timestamptz, done_by uuid references person(id), note text not null default '', course_id uuid references course(id), pos int not null default 0);
create index if not exists dev_plan_item_plan on dev_plan_item(plan_id);

-- concerns: confidential. The words are kept only here, never in the audit trail or a notification.
create table if not exists concern (id uuid primary key default gen_random_uuid(), key text not null unique, category text not null check (category in ('Workplace', 'Conduct', 'Pay', 'Workload', 'Safety', 'Other')), description text not null, about_id uuid references person(id), raised_by uuid not null references person(id), anonymous boolean not null default false, to_ceo boolean not null default false,
  owner_id uuid references person(id), stage text not null default 'new' check (stage in ('new', 'acknowledged', 'looking_into', 'resolved', 'closed')), due_on date, resolution text not null default '', created_at timestamptz not null default hq_now(), updated_at timestamptz not null default hq_now(), closed_at timestamptz, sample boolean not null default false,
  check (about_id is distinct from raised_by));
create index if not exists concern_open on concern(stage, created_at);
-- follow-up notes, and the concern's own trail (kind 'event'): who did what, shown only to those who may open the concern
create table if not exists concern_note (id uuid primary key default gen_random_uuid(), concern_id uuid not null references concern(id), kind text not null default 'note' check (kind in ('note', 'event')), author_id uuid references person(id), body text not null, shared boolean not null default false, due_on date, at timestamptz not null default hq_now());
create index if not exists concern_note_of on concern_note(concern_id, at);

-- proof that a training was finished hangs off the training. The allowed kinds are read from the live constraint, so kinds other changes add are kept.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and position('''course''' in d) = 0 then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''course''::text, ');
  end if;
end $$;

alter table review_cycle enable row level security; alter table review_rating enable row level security; alter table review_outcome enable row level security; alter table growth_proposal enable row level security; alter table probation enable row level security;
alter table training enable row level security; alter table skill_level enable row level security; alter table dev_plan enable row level security; alter table dev_plan_item enable row level security; alter table concern enable row level security; alter table concern_note enable row level security;
