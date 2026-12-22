-- A bill can be shared equally between departments. Empty means one department carries it, as before.
alter table bill add column share_depts text[] not null default '{}';
