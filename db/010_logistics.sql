-- Logistics, owner's earlier decisions (v2 port, part 4): Finance checks a delivery before it is packed, and stock that is lost waits for Finance before it leaves the books.
-- Finance's check on a delivery. Empty means it is still waiting for Finance.
alter table need add column if not exists fin_state text check (fin_state in ('cleared', 'held'));
alter table need add column if not exists fin_by uuid references person(id);
alter table need add column if not exists fin_at timestamptz;
alter table need add column if not exists fin_note text not null default '';
-- Deliveries already packed or further on went out before this check existed, so they count as cleared.
update need set fin_state = 'cleared', fin_note = 'Packed before Finance checked deliveries' where fin_state is null and stage in ('packed', 'sent', 'arrived', 'delivered');
-- A write-off is its own reason in the stock history.
alter table move drop constraint if exists move_reason_check;
alter table move add constraint move_reason_check check (reason in ('opening', 'received', 'sent', 'returned', 'damaged', 'count', 'written_off'));
-- Stock that would be lost (damage, a count that comes up short, a write-off) waits here until Finance approves it. Only then does stock move.
create table stock_ask (id uuid primary key default gen_random_uuid(), key text not null unique, item_id uuid not null references item(id), reason text not null check (reason in ('damaged', 'count', 'written_off')),
  qty int not null check (qty < 0), counted int check (counted >= 0), note text not null default '', stage text not null default 'waiting' check (stage in ('waiting', 'approved', 'refused')),
  asked_by uuid references person(id), asked_at timestamptz not null default hq_now(), decided_by uuid references person(id), decided_at timestamptz, why text not null default '',
  unit_cost bigint check (unit_cost >= 0), value bigint, move_id bigint references move(id), sample boolean not null default false,
  check (stage = 'waiting' or decided_at is not null), check (stage <> 'refused' or length(why) >= 3));
create index on stock_ask(item_id);
create index on stock_ask(stage);
alter table stock_ask enable row level security;
