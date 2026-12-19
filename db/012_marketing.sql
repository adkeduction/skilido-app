-- Marketing (v2 port, part 4): spend in the cash book can name its campaign, and posts keep a history of each reschedule.
alter table entry add column if not exists campaign_id uuid references campaign(id);
create index if not exists entry_campaign on entry (campaign_id) where campaign_id is not null;
-- One row each time a post's date moves: from when, to when, who moved it and why. A reason is required when the old date had passed or was within two days.
create table post_move (id bigserial primary key, post_id uuid not null references post(id) on delete cascade, from_date date not null, to_date date, by_id uuid references person(id), reason text not null default '', at timestamptz not null default hq_now(), sample boolean not null default false);
create index on post_move(post_id, at);
alter table post_move enable row level security;
