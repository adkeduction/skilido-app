-- Every request belongs to a department that decides it (docs/REQUEST-ROUTING.md). Attendance corrections are a request of their own, decided by HR.
alter table request drop constraint if exists request_type_check;
alter table request add constraint request_type_check check (type in ('leave','expense','purchase','help','attendance'));
alter table request add column if not exists att_status text check (att_status in ('present','remote','half'));
alter table request add constraint request_attendance_check check (type <> 'attendance' or (from_on is not null and att_status is not null));
update request set for_dept = case when type in ('leave') then 'HR' when type in ('expense','purchase') then 'FIN' else for_dept end where for_dept is null;
