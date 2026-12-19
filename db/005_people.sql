-- One reporting line, Super Admin, files, SalaryBox attendance, documents, claims, chat, announcements and push. Adds only; nothing existing is removed.
alter table person add column super_admin boolean not null default false, add column salarybox_id text unique, add column employee_code text;
-- Everyone reports to the CEO. Department heads still run their department's work.
update person set manager_id = (select head_id from department where code = 'LEAD') where id <> (select head_id from department where code = 'LEAD');
update person set manager_id = null where id = (select head_id from department where code = 'LEAD');
create function lead_of(p uuid) returns uuid language sql stable as $$ select coalesce((select d.head_id from department d join person x on d.code = any(x.depts) where x.id = p and d.head_id is not null and d.head_id <> p order by d.pos limit 1), (select manager_id from person where id = p)) $$;
-- Requests already waiting with a head go to the CEO. Where the CEO was the second step, the first is dropped.
delete from request_step s using request r where r.id = s.request_id and r.stage = 'waiting' and r.type <> 'help' and s.decision is null and s.approver_id <> (select head_id from department where code = 'LEAD') and exists (select 1 from request_step t where t.request_id = s.request_id and t.decision is null and t.approver_id = (select head_id from department where code = 'LEAD'));
update request_step s set approver_id = (select head_id from department where code = 'LEAD') from request r where r.id = s.request_id and r.stage = 'waiting' and r.type <> 'help' and s.decision is null and r.requester_id <> (select head_id from department where code = 'LEAD');

create table secret (key text primary key, value text not null);   -- never returned by any page
create table file (id uuid primary key default gen_random_uuid(), kind text check (kind in ('request','paper','chat','announcement')), ref_id uuid, name text not null, mime text not null, size int not null check (size > 0), sha text not null, data bytea not null, uploaded_by uuid not null references person(id), at timestamptz not null default hq_now(), sample boolean not null default false, check ((kind is null) = (ref_id is null)));
create index on file(kind, ref_id); create index on file(sha); create index on file(uploaded_by) where kind is null;

alter table attendance drop constraint attendance_status_check, add constraint attendance_status_check check (status in ('present','remote','half','leave','absent')),
  add column source text not null default 'hq' check (source in ('hq','salarybox','file','hr','leave')), add column hours numeric(5,2), add column late_min int not null default 0, add column early_min int not null default 0, add column over_min int not null default 0;
update attendance set source = 'leave' where status = 'leave';
create table attendance_feed (person_id uuid not null references person(id), on_date date not null, status text not null check (status in ('present','half','leave','absent','week_off','holiday')), label text not null default '', in_at timestamptz, out_at timestamptz, hours numeric(5,2), late_min int not null default 0, early_min int not null default 0, over_min int not null default 0, shift text, source text not null check (source in ('salarybox','file')), kept text check (kept in ('hq','feed')), at timestamptz not null default hq_now(), primary key (person_id, on_date));
create table sync_run (id bigserial primary key, source text not null, at timestamptz not null default hq_now(), by_id uuid references person(id), from_on date, to_on date, rows int not null default 0, changed int not null default 0, ok boolean not null, note text not null default '');

alter table paper add column if not exists issued_on date, add column if not exists reason text, add column if not exists checked_by uuid references person(id);
alter table paper drop constraint if exists paper_stage_check, drop constraint if exists paper_type_check;
alter table paper add constraint paper_stage_check check (stage in ('to_sign','to_verify','signed','verified','rejected','expired')), add constraint paper_type_check check (type in ('Offer letter','Agreement','ID proof','Certificate','Declaration','Policy','Employment history','Other'));
create index if not exists paper_person on paper(person_id);
create table past_job (id uuid primary key default gen_random_uuid(), person_id uuid not null references person(id), company text not null, role text not null default '', from_on date, to_on date, created_by uuid references person(id), at timestamptz not null default hq_now(), sample boolean not null default false, check (to_on is null or from_on is null or to_on >= from_on));
create index on past_job(person_id);

insert into account(code,name,type,behaves,direct) values ('2250','Staff claims to pay','liability',null,false) on conflict do nothing;
alter table request drop constraint request_stage_check, add constraint request_stage_check check (stage in ('waiting','approved','awaiting','rejected','withdrawn','paid','done')),
  add column accrued boolean not null default false, add column paid_ref text, add column paid_on date, add column paid_by uuid references person(id), add column received_at timestamptz, add column returned_why text;

create table chat (id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('company','dept','group','direct')), name text not null default '', dept text unique references department(code), pair text unique, created_by uuid references person(id), at timestamptz not null default hq_now(), last_at timestamptz not null default hq_now());
create unique index on chat(kind) where kind = 'company';
create table chat_member (chat_id uuid not null references chat(id), person_id uuid not null references person(id), seen bigint not null default 0, muted boolean not null default false, joined_at timestamptz not null default hq_now(), primary key (chat_id, person_id));
create index on chat_member(person_id);
create table chat_msg (id bigserial primary key, chat_id uuid not null references chat(id), author_id uuid not null references person(id), body text not null default '', tag uuid not null, reply_to bigint references chat_msg(id), at timestamptz not null default hq_now(), removed_at timestamptz, removed_by uuid references person(id), unique (author_id, tag));
create index on chat_msg(chat_id, id desc); create index on chat_msg(author_id, at desc);
create table chat_report (id uuid primary key default gen_random_uuid(), msg_id bigint not null references chat_msg(id), by_id uuid not null references person(id), reason text not null, body text not null, state text not null default 'open' check (state in ('open','removed','dismissed')), decided_by uuid references person(id), decided_at timestamptz, note text not null default '', at timestamptz not null default hq_now(), unique (msg_id, by_id));
create table chat_pause (person_id uuid primary key references person(id), until timestamptz not null, reason text not null, by_id uuid references person(id), at timestamptz not null default hq_now());
create table chat_refused (id bigserial primary key, person_id uuid not null references person(id), why text not null check (why in ('language','spam')), at timestamptz not null default hq_now());
create index on chat_refused(person_id, at desc);

create table announcement (id uuid primary key default gen_random_uuid(), title text not null, body text not null default '', level text not null default 'normal' check (level in ('normal','important','urgent')), depts text[] not null default '{}', people uuid[] not null default '{}', needs_ack boolean not null default false, stage text not null default 'scheduled' check (stage in ('scheduled','published','withdrawn')), publish_at timestamptz not null, published_at timestamptz, created_by uuid not null references person(id), created_at timestamptz not null default hq_now(), sample boolean not null default false);
create index on announcement(stage, publish_at);
create table announcement_to (announcement_id uuid not null references announcement(id), person_id uuid not null references person(id), read_at timestamptz, ack_at timestamptz, primary key (announcement_id, person_id));
create index on announcement_to(person_id);
create table push_sub (endpoint text primary key, person_id uuid not null references person(id) on delete cascade, p256dh text not null, auth text not null, device text not null default '', at timestamptz not null default hq_now());
create index on push_sub(person_id);

insert into setting(key,value) select 'attendance_source', '"salarybox"' where exists (select 1 from setting) on conflict do nothing;
insert into setting(key,value) select 'work_day', '{"start":"09:30","end":"18:30","grace":10}' where exists (select 1 from setting) on conflict do nothing;
insert into setting(key,value) select 'blocked_words', '[]' where exists (select 1 from setting) on conflict do nothing;
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = current_schema() loop execute format('alter table %I.%I enable row level security', current_schema(), t.tablename); end loop;
end $$;
