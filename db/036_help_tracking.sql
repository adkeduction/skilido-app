-- Help between departments is tracked in four steps: Open (waiting), In progress (working), Resolved, Closed (server/helpdesk.ts, docs/REQUEST-ROUTING.md).
alter table request drop constraint if exists request_stage_check;
alter table request add constraint request_stage_check check (stage in ('waiting','approved','awaiting','rejected','withdrawn','paid','done','working','resolved','closed'));
alter table request add column if not exists from_dept text;
alter table request add column if not exists assignee_id uuid references person(id);
alter table request add column if not exists resolution text;
alter table request add column if not exists resolved_at timestamptz;
alter table request add column if not exists resolved_by uuid references person(id);
alter table request add column if not exists closed_at timestamptz;
create index if not exists request_help on request(for_dept, stage) where type = 'help';

update request r set from_dept = (select p.depts[1] from person p where p.id = r.requester_id) where r.type = 'help' and r.from_dept is null;
-- Help approved before this change: the head had accepted it and the asker got a task to follow it up. Where that task is finished it is closed;
-- otherwise it is in progress with whoever accepted it. The task and the decision stay as they were.
update request r set stage = 'closed', closed_at = t.closed_at from task t where r.type = 'help' and r.stage in ('approved','done') and t.stage = 'done' and t.detail ~ ('(^|\n)Request ' || r.key || '$');
update request r set stage = 'working', assignee_id = (select s.approver_id from request_step s join person p on p.id = s.approver_id where s.request_id = r.id and s.decision = 'approved' and p.status = 'active' order by s.seq desc limit 1) where r.type = 'help' and r.stage in ('approved','done');
insert into audit(action, kind, record_id, label) select case r.stage when 'closed' then 'closed before tracking began' else 'moved into progress tracking' end, 'request', r.id, r.title from request r where r.type = 'help' and r.stage in ('working','closed');
