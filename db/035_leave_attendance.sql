-- Leave is approved by the CEO only; Sundays and declared holidays are never leave; the office day is 9:30 to 6:30.

-- The days between two dates that count: not a Sunday, not a declared holiday.
create function working_days(a date, b date) returns int language sql stable as $$ select count(*)::int from generate_series(a::timestamp, b::timestamp, interval '1 day') g where extract(isodow from g) <> 7 and not exists(select 1 from holiday h where h.on_date = g::date) $$;

-- Leave already waiting moves to the CEO, as one step. Nobody is ever asked to decide their own.
delete from request_step s using request r where r.id = s.request_id and r.type = 'leave' and r.stage = 'waiting' and s.decision is null and s.seq > (select min(x.seq) from request_step x where x.request_id = s.request_id and x.decision is null);
insert into notification(person_id, text, detail, href, level, dedupe)
  select d.head_id, 'To approve: ' || p.name || ', ' || r.title, 'Leave is now approved by the CEO.', '/requests', 'act', 'leaveceo:' || r.id
  from request r join request_step s on s.request_id = r.id and s.decision is null join person p on p.id = r.requester_id join department d on d.code = 'LEAD'
  where r.type = 'leave' and r.stage = 'waiting' and d.head_id is not null and s.approver_id <> d.head_id and r.requester_id <> d.head_id
  on conflict (dedupe) do nothing;
update request_step s set approver_id = d.head_id from request r, department d
  where r.id = s.request_id and r.type = 'leave' and r.stage = 'waiting' and s.decision is null and d.code = 'LEAD' and d.head_id is not null and r.requester_id <> d.head_id;

-- Approved leave no longer marks Sundays or holidays.
delete from attendance a where a.status = 'leave' and a.source = 'leave' and a.in_at is null and working_days(a.on_date, a.on_date) = 0;

insert into setting(key, value) select 'work_day', '{"start":"09:30","end":"18:30","grace":5}'::jsonb where exists (select 1 from setting) on conflict (key) do update set value = excluded.value;
