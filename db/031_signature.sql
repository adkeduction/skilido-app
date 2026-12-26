-- The CEO's signature, and approval tied to the exact wording the CEO read. Additive and safe to run again. To undo: docs/ROLLBACK.md.
-- The image is sealed with the document key and kept out of the file table, so no file address can serve it. Removing it wipes the bytes.
create table if not exists signature (
  id uuid primary key default gen_random_uuid(), image bytea, mime text not null check (mime in ('image/png','image/jpeg')), sha text not null,
  uploaded_by uuid not null references person(id), created_at timestamptz not null default hq_now(), removed_at timestamptz,
  check (removed_at is not null or image is not null));
create unique index if not exists signature_one_live on signature((true)) where removed_at is null;
alter table signature enable row level security;
alter table letter add column if not exists signature_id uuid references signature(id), add column if not exists approved_stamp text;
alter table letter drop constraint if exists letter_state_check;
alter table letter add constraint letter_state_check check (state in ('draft','review','approved','issued','superseded','dropped','rejected'));
