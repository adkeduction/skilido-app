-- Letters (HR and Finance operations): templates the CEO approves, and the letters written from them.
-- Additive and safe to run again. An issued letter keeps its frozen PDF in the file table, so a later template never changes it.
create table if not exists letter_template (
  id uuid primary key default gen_random_uuid(), root_id uuid not null, version int not null default 1 check (version > 0),
  type text not null check (type in ('offer', 'revised_offer', 'appointment', 'confirmation', 'increment', 'promotion', 'probation', 'employment', 'relieving', 'experience', 'relieving_experience')),
  name text not null, body text not null, note text not null default '', state text not null default 'draft' check (state in ('draft','approved','retired')),
  created_by uuid references person(id), created_at timestamptz not null default hq_now(), updated_at timestamptz not null default hq_now(), approved_by uuid references person(id), approved_at timestamptz, sample boolean not null default false,
  unique (root_id, version));
create unique index if not exists letter_template_one_approved on letter_template(root_id) where state = 'approved';
create unique index if not exists letter_template_one_draft on letter_template(root_id) where state = 'draft';
create table if not exists letter (
  id uuid primary key default gen_random_uuid(), key text not null unique,
  type text not null check (type in ('offer', 'revised_offer', 'appointment', 'confirmation', 'increment', 'promotion', 'probation', 'employment', 'relieving', 'experience', 'relieving_experience')),
  state text not null default 'draft' check (state in ('draft','review','approved','issued','superseded','dropped')),
  person_id uuid references person(id), candidate_id uuid references candidate(id) on delete set null, to_name text not null, to_email text,
  template_root uuid not null, template_id uuid references letter_template(id), fields jsonb not null default '{}',
  ref text unique, issued_on date, issued_by uuid references person(id), approved_by uuid references person(id), approved_at timestamptz, sent_back text,
  file_id uuid references file(id), paper_id uuid references paper(id), replaces_id uuid references letter(id), emailed_at timestamptz,
  created_by uuid references person(id), created_at timestamptz not null default hq_now(), updated_at timestamptz not null default hq_now(), sample boolean not null default false,
  check (state not in ('issued','superseded') or (ref is not null and issued_on is not null and file_id is not null)));
create index if not exists letter_person on letter(person_id); create index if not exists letter_candidate on letter(candidate_id); create index if not exists letter_state on letter(state, created_at desc); create index if not exists letter_replaces on letter(replaces_id);
alter table letter_template enable row level security; alter table letter enable row level security;
-- The frozen PDF of a letter to a candidate, who has no document folder yet, is a file of kind 'letter'. The allowed kinds are read from the live constraint, so kinds other changes add are kept.
do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conrelid = 'file'::regclass and conname = 'file_kind_check';
  if d is not null and position('''letter''' in d) = 0 then
    execute 'alter table file drop constraint file_kind_check';
    execute 'alter table file add constraint file_kind_check ' || replace(d, 'ARRAY[', 'ARRAY[''letter''::text, ');
  end if;
end $$;
-- Starter templates, one for each kind of letter that has none. They arrive as drafts: nothing can be issued from them until the CEO approves the wording.
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'offer', 'Offer letter', 'Dear {{name}},

We are pleased to offer you the position of {{designation}} in the {{department}} department at {{company_name}}.

Your joining date will be {{joining_date}}. Your salary will be {{salary_month}} a month.

Please reply to confirm that you accept this offer.

We look forward to working with you.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'offer');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'revised_offer', 'Revised offer letter', 'Dear {{name}},

This letter replaces the offer we sent you earlier.

We offer you the position of {{designation}} in the {{department}} department at {{company_name}}. Your joining date will be {{joining_date}}. Your salary will be {{salary_month}} a month.

Please reply to confirm that you accept this revised offer.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'revised_offer');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'appointment', 'Appointment letter', 'Dear {{name}},

We are pleased to appoint you as {{designation}} in the {{department}} department at {{company_name}}, with effect from {{joining_date}}.

Your salary is {{salary_month}} a month.

We welcome you to the team.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'appointment');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'confirmation', 'Confirmation letter', 'Dear {{name}},

We are pleased to confirm your employment as {{designation}} in the {{department}} department at {{company_name}}, with effect from {{effective_date}}.

Thank you for your work so far.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'confirmation');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'increment', 'Increment letter', 'Dear {{name}},

We are pleased to tell you that your salary has been revised to {{new_salary_month}} a month, with effect from {{effective_date}}.

Thank you for your contribution to {{company_name}}.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'increment');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'promotion', 'Promotion letter', 'Dear {{name}},

We are pleased to tell you that you have been promoted to {{new_designation}} in the {{department}} department, with effect from {{effective_date}}.

Congratulations, and thank you for your contribution to {{company_name}}.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'promotion');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'probation', 'Probation completion letter', 'Dear {{name}},

We are pleased to tell you that you have completed your probation as {{designation}} in the {{department}} department, with effect from {{effective_date}}.

Thank you for your work so far.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'probation');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'employment', 'Employment certificate', 'To whom it may concern,

This is to certify that {{name}} has been working with {{company_name}} as {{designation}} in the {{department}} department since {{joining_date}}.

This certificate is issued at the request of the employee.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'employment');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'relieving', 'Relieving letter', 'Dear {{name}},

This is to confirm that you have been relieved from your duties as {{designation}} at {{company_name}}. Your last working day was {{last_working_date}}.

We wish you well.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'relieving');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'experience', 'Experience letter', 'To whom it may concern,

This is to certify that {{name}} worked with {{company_name}} as {{designation}} in the {{department}} department from {{joining_date}} to {{last_working_date}}.

We wish {{name}} well.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'experience');
insert into letter_template(id, root_id, type, name, body, note) select g, g, 'relieving_experience', 'Relieving and experience letter', 'To whom it may concern,

This is to certify that {{name}} worked with {{company_name}} as {{designation}} in the {{department}} department from {{joining_date}} to {{last_working_date}}, and has been relieved from duties with effect from {{last_working_date}}.

We wish {{name}} well.', 'Starter wording. HR and the CEO must read and correct it before it is approved. It holds no legal or contract terms: add the ones the company uses.' from (select gen_random_uuid() g) x where not exists (select 1 from letter_template where type = 'relieving_experience');
