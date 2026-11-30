-- Skilido One identity store (project qpcdaelthbydyldpetrx).
-- Holds only: who a person is, which platform accounts are theirs, their children links, consent, sessions, audit.
-- Learning, shop, membership and school records stay in FLY and Icons Family Club.
-- Every table has row level security ON with NO policies, and no grants to anon or authenticated:
-- the browser can never read or write these tables. Only the `identity` edge function (service role) can.

create extension if not exists pgcrypto;

create table if not exists public.sk_person (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  ecosystem text check (ecosystem in ('b2b', 'b2c')),
  pin_hash text,
  pin_fail int not null default 0,
  pin_locked_until timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.sk_contact (
  value text primary key,                       -- verified mobile (10 digits) or email
  kind text not null check (kind in ('mobile', 'email')),
  person_id uuid not null references public.sk_person(id) on delete cascade,
  verified_at timestamptz not null default now()
);
create index if not exists sk_contact_person on public.sk_contact(person_id);
create table if not exists public.sk_account_link (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.sk_person(id) on delete cascade,
  sys text not null check (sys in ('fly', 'club')),
  ref text not null,                             -- that platform's own user id
  role text not null,
  how text not null,                             -- pin | roster+mobile | school-office | created | existing
  created_at timestamptz not null default now(),
  unique (sys, ref)                              -- one platform account can belong to one Skilido person only
);
create index if not exists sk_link_person on public.sk_account_link(person_id);
create table if not exists public.sk_child (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.sk_person(id) on delete cascade,
  kind text not null check (kind in ('fly', 'b2c')),
  fly_id text,
  name text not null,
  grade int,
  cls text,
  school text,
  school_id text,
  upgraded_from text,
  starter jsonb,
  avatar jsonb,
  created_at timestamptz not null default now(),
  unique (person_id, fly_id)
);
create index if not exists sk_child_person on public.sk_child(person_id);
create table if not exists public.sk_consent (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.sk_person(id) on delete cascade,
  version text not null,
  items jsonb not null,
  at timestamptz not null default now()
);
create index if not exists sk_consent_person on public.sk_consent(person_id);
create table if not exists public.sk_otp (
  contact text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0
);
create table if not exists public.sk_session (
  token_hash text primary key,                   -- only a hash of the session token is stored
  person_id uuid not null references public.sk_person(id) on delete cascade,
  contact text not null,
  kind text not null,
  is_full boolean not null default false,
  keep boolean not null default false,
  found jsonb not null default '[]'::jsonb,
  expires_at timestamptz not null,
  idle_at timestamptz not null
);
create index if not exists sk_session_person on public.sk_session(person_id);
create index if not exists sk_session_exp on public.sk_session(expires_at);
create table if not exists public.sk_review (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.sk_person(id) on delete cascade,
  token text not null,
  name text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  at timestamptz not null default now()
);
create table if not exists public.sk_ticket (
  token_hash text primary key,
  person_id uuid not null references public.sk_person(id) on delete cascade,
  sys text not null,
  ref text not null,
  expires_at timestamptz not null,
  used boolean not null default false
);
create table if not exists public.sk_rate (
  key text primary key,
  n int not null,
  reset_at timestamptz not null
);
create table if not exists public.sk_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  type text not null,
  person_id uuid,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists sk_audit_at on public.sk_audit(at desc);

-- atomic rate counter: returns true when the caller is over the limit
create or replace function public.sk_hit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  insert into public.sk_rate as r (key, n, reset_at) values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update set
    n = case when r.reset_at < now() then 1 else r.n + 1 end,
    reset_at = case when r.reset_at < now() then now() + make_interval(secs => p_window_seconds) else r.reset_at end
  returning n into v_n;
  return v_n > p_max;
end $$;

-- STAND-INS for FLY and the Club. Synthetic rows only, filled by the function's seed action.
-- Dropped when the real platform connectors replace them.
create table if not exists public.standin_fly_student (id text primary key, name text not null, class_code text not null, class_label text not null, school_id text not null, school text not null, city text, teacher text, parent_mobile text, growth jsonb not null default '{}'::jsonb);
create table if not exists public.standin_fly_account (id text primary key, role text not null, name text not null, mobile text not null, pin_hash text, cls text, fail int not null default 0, locked_until timestamptz);
create table if not exists public.standin_fly_guardian_link (guardian text not null references public.standin_fly_account(id), student text not null references public.standin_fly_student(id), primary key (guardian, student));
create table if not exists public.standin_club_member (id text primary key, name text not null, mobile text not null, pin_hash text, card text not null, role text not null, points int not null default 0, children jsonb not null default '[]'::jsonb, fail int not null default 0, locked_until timestamptz);

do $$ declare t record; begin
  for t in select schemaname, tablename from pg_tables where schemaname = 'public' and (tablename like 'sk\_%' or tablename like 'standin\_%') loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
    execute format('revoke all on %I.%I from anon, authenticated', t.schemaname, t.tablename);
    execute format('grant all on %I.%I to service_role', t.schemaname, t.tablename);
  end loop;
end $$;
revoke all on function public.sk_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.sk_hit(text, int, int) to service_role;
grant usage, select on all sequences in schema public to service_role;
