-- Hiring: what a vacancy asks and which steps it has, what an applicant tells us, HR's own review, and the emails a candidate gets.
-- Additive and safe to run again.
alter table opening add column if not exists location text not null default '';
alter table opening add column if not exists job_type text not null default '';
alter table opening add column if not exists experience text not null default '';
alter table opening add column if not exists questions jsonb not null default '[]';
alter table opening add column if not exists steps jsonb not null default '["screening","shortlisted","interview"]';

alter table candidate add column if not exists profile jsonb not null default '{}';
alter table candidate add column if not exists answers jsonb not null default '[]';
alter table candidate add column if not exists rating integer;
alter table candidate add column if not exists rating_note text;
alter table candidate drop constraint if exists candidate_stage_check;
alter table candidate add constraint candidate_stage_check check (stage in ('applied', 'screening', 'shortlisted', 'exam', 'interview', 'selected', 'offer', 'accepted', 'hired', 'on_hold', 'not_selected', 'withdrawn'));

alter table mail add column if not exists candidate_id uuid;
alter table mail add column if not exists reply_to text;
alter table mail add column if not exists ics text;
alter table mail add column if not exists file_id uuid;
create index if not exists mail_candidate on mail(candidate_id) where candidate_id is not null;
