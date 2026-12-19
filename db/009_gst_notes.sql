-- Place of supply by GST state code; debit notes as invoices of their own kind; credit notes against an invoice (v2 port, part 1).
alter table invoice add column if not exists place_of_supply text;
alter table invoice add column if not exists kind text not null default 'invoice' check (kind in ('invoice', 'debit_note'));
alter table invoice add column if not exists of_invoice uuid references invoice(id);
alter table invoice add column if not exists credited bigint not null default 0 check (credited >= 0);
create table credit_note (id uuid primary key default gen_random_uuid(), key text not null unique, invoice_id uuid not null references invoice(id), number text unique, stage text not null default 'draft' check (stage in ('draft', 'approved')),
  on_date date not null, reason text not null, gst_pct numeric not null check (gst_pct >= 0 and gst_pct <= 100), subtotal bigint not null check (subtotal > 0), cgst bigint not null default 0, sgst bigint not null default 0, igst bigint not null default 0, total bigint not null check (total > 0),
  created_by uuid references person(id), approved_by uuid references person(id), journal_id uuid references journal(id), created_at timestamptz not null default hq_now(), sample boolean not null default false);
create index on credit_note(invoice_id);
alter table credit_note enable row level security;
