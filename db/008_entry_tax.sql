-- Money in and out with GST worked out from its rate, and TDS (v2 port, part 1).
-- TDS kept back from a supplier is owed to the government; TDS a customer kept back from us is a claim against our tax.
-- The bank moves by what was actually paid or received: the amount less TDS.
insert into account(code,name,type,behaves,direct) values
 ('1310','TDS deducted by customers, to claim','asset',null,false),
 ('2310','TDS to deposit with the government','liability',null,false)
on conflict do nothing;
alter table entry add column if not exists gst_rate numeric(5,2) check (gst_rate between 0 and 100);
alter table entry add column if not exists tds bigint not null default 0 check (tds >= 0);
alter table entry add column if not exists tds_rate numeric(5,2) check (tds_rate between 0 and 100);
alter table entry add column if not exists void_reason text;
alter table entry add constraint entry_tds_below_amount check (tds < amount);
-- TDS on payments against invoices and bills: the school keeps some back from what it pays us, and we keep some back from a supplier.
alter table receipt add column if not exists tds bigint not null default 0 check (tds >= 0);
alter table bill_payment add column if not exists tds bigint not null default 0 check (tds >= 0);
create index if not exists receipt_reference on receipt (lower(btrim(reference)));
create index if not exists bill_payment_reference on bill_payment (lower(btrim(reference)));
create index if not exists entry_reference on entry (lower(btrim(reference))) where reference <> '';
