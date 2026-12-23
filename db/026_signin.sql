-- Sign-in by email code, then a 6-digit PIN or the phone's own fingerprint or face check on that device for 30 days.
create table signin_code (person_id uuid primary key references person(id), hash text, until timestamptz, tries int not null default 0, sent int not null default 0, sent_from timestamptz not null default now());
create table signin_pin (person_id uuid primary key references person(id), pin_hash text not null, at timestamptz not null default now());
create table device (id uuid primary key default gen_random_uuid(), person_id uuid not null references person(id), hash text not null unique, code_at timestamptz not null default now(), bad int not null default 0,
  cred_id text, cred_key text, challenge text, challenge_until timestamptz, seen_at timestamptz not null default now());
create index on device(person_id);
alter table signin_code enable row level security;
alter table signin_pin enable row level security;
alter table device enable row level security;
-- New files can be kept in file storage (Cloudflare R2), still sealed; `stored` is then their name there and `data` is empty.
alter table file add column stored text;
