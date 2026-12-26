-- Generated from server/kinds.ts by `npm run schema`. Do not edit by hand.

create table school (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'prospect' check (stage in ('prospect', 'onboarding', 'live', 'at_risk', 'ended')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  city text not null,
  state text,
  board text check (board in ('State', 'CBSE', 'ICSE', 'IB / Cambridge')),
  students integer check (students >= 0),
  fee_range text check (fee_range in ('Not yet known', 'Below ₹40,000', '₹40,000–₹60,000', '₹60,000–₹80,000', '₹80,000 and above')),
  vertical_id uuid,
  contact_name text,
  contact_role text,
  phone text,
  email text,
  gstin text,
  address text,
  cs_id uuid,
  renewal_on date
);
create index on school(owner_id);
create index on school(stage);
create index on school(created_at desc);

create table task (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'to_do' check (stage in ('to_do', 'doing', 'review', 'done')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  detail text,
  due_on date,
  priority text check (priority in ('Normal', 'High', 'Urgent')),
  school_id uuid,
  deal_id uuid
);
create index on task(owner_id);
create index on task(stage, due_on);
create index on task(created_at desc);

create table deal (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'lead' check (stage in ('lead', 'qualified', 'demo_scheduled', 'demo', 'proposal_draft', 'proposal', 'negotiation', 'signed', 'on_hold', 'won', 'lost')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  school_id uuid not null,
  product_id uuid,
  students integer check (students >= 0),
  value bigint check (value >= 0),
  expected_on date,
  next_step text,
  next_on date,
  source text check (source in ('Visit', 'Referral', 'Website', 'Event', 'Campaign', 'Spotlight', 'Other')),
  campaign_id uuid,
  advance_pct numeric check (advance_pct >= 0 and advance_pct <= 100),
  requirements text,
  terms text,
  lost_reason text,
  hold_reason text,
  next_time text,
  spotlight text check (spotlight in ('Not discussed', 'Interested', 'Registered')),
  notes text
);
create index on deal(owner_id);
create index on deal(stage, next_on);
create index on deal(created_at desc);

create table visit (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'planned' check (stage in ('planned', 'done', 'cancelled')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  purpose text not null,
  type text check (type in ('Visit', 'Meeting', 'Demo', 'Call', 'Message', 'WhatsApp', 'Referral')),
  school_id uuid not null,
  deal_id uuid,
  on_date date not null,
  contact_id uuid,
  met text,
  outcome text,
  wants text,
  follow_up_on date,
  follow_up_time text,
  concerns text,
  next_step text,
  cost bigint check (cost >= 0)
);
create index on visit(owner_id);
create index on visit(stage, on_date);
create index on visit(created_at desc);

create table contact (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'current' check (stage in ('current', 'left')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  school_id uuid not null,
  role text,
  decides text check (decides in ('Decides', 'Influences', 'Day to day', 'Accounts')),
  phone text,
  email text,
  note text
);
create index on contact(owner_id);
create index on contact(stage);
create index on contact(created_at desc);

create table quote (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'draft' check (stage in ('draft', 'sent', 'accepted', 'declined')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  deal_id uuid not null,
  school_id uuid not null,
  valid_till date,
  discount_pct numeric check (discount_pct >= 0 and discount_pct <= 100),
  total bigint not null check (total >= 0),
  terms text
);
create index on quote(owner_id);
create index on quote(stage, valid_till);
create index on quote(created_at desc);

create table campaign (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'planned' check (stage in ('planned', 'live', 'finished', 'stopped')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  channel text check (channel in ('Social', 'Search', 'Event', 'Email', 'Outdoor', 'Partner')),
  starts_on date,
  ends_on date,
  budget bigint check (budget >= 0),
  goal_leads integer check (goal_leads >= 0),
  brief text
);
create index on campaign(owner_id);
create index on campaign(stage, ends_on);
create index on campaign(created_at desc);

create table post (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'idea' check (stage in ('idea', 'drafting', 'ready', 'published', 'dropped')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  channel text check (channel in ('Instagram', 'LinkedIn', 'Facebook', 'YouTube', 'Website', 'Email')),
  on_date date,
  campaign_id uuid,
  copy text,
  link text,
  reach integer check (reach >= 0),
  impressions integer check (impressions >= 0),
  engagement integer check (engagement >= 0)
);
create index on post(owner_id);
create index on post(stage, on_date);
create index on post(created_at desc);

create table lead (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'new' check (stage in ('new', 'contacted', 'with_sales', 'won', 'lost')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  city text,
  contact_name text,
  phone text,
  email text,
  platform text not null check (platform in ('Instagram', 'Facebook', 'Google', 'LinkedIn', 'YouTube', 'WhatsApp', 'Website', 'Event', 'Email', 'Referral', 'Other')),
  campaign_id uuid,
  interest text check (interest in ('Warm', 'Hot', 'Cold')),
  students integer check (students >= 0),
  product_id uuid,
  wants text,
  next_on date,
  reason text,
  school_id uuid,
  deal_id uuid
);
create index on lead(owner_id);
create index on lead(stage, next_on);
create index on lead(created_at desc);

create table adstat (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'recorded' check (stage in ('recorded')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  campaign_id uuid not null,
  platform text not null check (platform in ('Instagram', 'Facebook', 'Google', 'LinkedIn', 'YouTube', 'WhatsApp', 'Website', 'Event', 'Email', 'Referral', 'Other')),
  month text not null,
  impressions integer check (impressions >= 0),
  reach integer check (reach >= 0),
  engagement integer check (engagement >= 0),
  clicks integer check (clicks >= 0),
  spend bigint check (spend >= 0),
  name text
);
create index on adstat(owner_id);
create index on adstat(stage);
create index on adstat(created_at desc);

create table creative (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'requested' check (stage in ('requested', 'making', 'review', 'done', 'dropped')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  format text check (format in ('Brochure', 'Deck', 'Poster', 'Video', 'Social', 'Other')),
  due_on date,
  brief text,
  link text
);
create index on creative(owner_id);
create index on creative(stage, due_on);
create index on creative(created_at desc);

create table resource (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'current' check (stage in ('current', 'outdated')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  type text check (type in ('Brochure', 'Deck', 'Case study', 'Video', 'Price sheet')),
  link text not null,
  note text
);
create index on resource(owner_id);
create index on resource(stage);
create index on resource(created_at desc);

create table webstat (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'recorded' check (stage in ('recorded')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  source text not null,
  month text not null,
  visits integer not null check (visits >= 0),
  enquiries integer check (enquiries >= 0),
  note text not null
);
create index on webstat(owner_id);
create index on webstat(stage);
create index on webstat(created_at desc);

create table launch (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'running' check (stage in ('running', 'live', 'stopped')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  school_id uuid not null,
  deal_id uuid,
  target_on date,
  notes text
);
create index on launch(owner_id);
create index on launch(stage, target_on);
create index on launch(created_at desc);

create table service (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'to_activate' check (stage in ('to_activate', 'active', 'paused', 'ended')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  school_id uuid not null,
  product_id uuid,
  students integer check (students >= 0),
  starts_on date,
  ends_on date,
  deal_id uuid
);
create index on service(owner_id);
create index on service(stage, ends_on);
create index on service(created_at desc);

create table issue (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'open' check (stage in ('open', 'working', 'waiting', 'resolved')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  area text check (area in ('Service', 'Training', 'Material', 'Technology', 'Billing')),
  severity text check (severity in ('Normal', 'High', 'Critical')),
  school_id uuid,
  product_id uuid,
  sprint_id uuid,
  due_on date,
  detail text,
  resolution text,
  escalated_to text,
  escalated_on date
);
create index on issue(owner_id);
create index on issue(stage, due_on);
create index on issue(created_at desc);

create table opsvisit (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'planned' check (stage in ('planned', 'done', 'cancelled')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  purpose text not null,
  school_id uuid not null,
  on_date date not null,
  findings text,
  outcome text check (outcome in ('All well', 'Follow-up needed', 'Concern raised')),
  follow_up_on date,
  followed_up_on date
);
create index on opsvisit(owner_id);
create index on opsvisit(stage, on_date);
create index on opsvisit(created_at desc);

create table commitment (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'open' check (stage in ('open', 'kept', 'broken')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  promise text not null,
  school_id uuid not null,
  due_on date not null,
  made_by text
);
create index on commitment(owner_id);
create index on commitment(stage, due_on);
create index on commitment(created_at desc);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'new' check (stage in ('new', 'acted_on')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  summary text not null,
  school_id uuid not null,
  score integer not null check (score >= 1 and score <= 5),
  topic text check (topic in ('Overall', 'Content', 'Training', 'Material', 'Product', 'Support')),
  from_name text,
  detail text,
  outcome text
);
create index on feedback(owner_id);
create index on feedback(stage);
create index on feedback(created_at desc);

create table risk (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'open' check (stage in ('open', 'reducing', 'closed')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  impact text check (impact in ('Medium', 'High', 'Low')),
  school_id uuid,
  plan text,
  review_on date
);
create index on risk(owner_id);
create index on risk(stage, review_on);
create index on risk(created_at desc);

create table compliance (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'to_do' check (stage in ('to_do', 'in_progress', 'overdue', 'done')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  item text not null,
  school_id uuid,
  requirement text,
  due_on date not null,
  renew_months integer check (renew_months >= 1 and renew_months <= 120),
  evidence text,
  prev_id uuid
);
create index on compliance(owner_id);
create index on compliance(stage, due_on);
create index on compliance(created_at desc);

create table content (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'brief' check (stage in ('brief', 'drafting', 'review', 'changes', 'approved', 'published', 'dropped')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  type text check (type in ('Curriculum', 'Module', 'Lesson plan', 'Workshop', 'Book', 'Kit', 'Lesson', 'Video', 'Assessment')),
  product_id uuid,
  grades text,
  reviewer_id uuid,
  due_on date,
  link text,
  changes text
);
create index on content(owner_id);
create index on content(stage, due_on);
create index on content(created_at desc);

create table session (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'to_schedule' check (stage in ('to_schedule', 'scheduled', 'done', 'cancelled')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  type text check (type in ('Teacher training', 'Orientation', 'Workshop', 'Academic support')),
  school_id uuid,
  on_date date,
  planned integer check (planned >= 0),
  attended integer check (attended >= 0),
  notes text,
  deal_id uuid
);
create index on session(owner_id);
create index on session(stage, on_date);
create index on session(created_at desc);

create table feature (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'idea' check (stage in ('idea', 'planned', 'building', 'released', 'parked')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  product_id uuid,
  impact text check (impact in ('Medium', 'High', 'Low')),
  why text,
  target_on date,
  release_id uuid
);
create index on feature(owner_id);
create index on feature(stage, target_on);
create index on feature(created_at desc);

create table sprint (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'planned' check (stage in ('planned', 'running', 'finished')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  goal text,
  starts_on date not null,
  ends_on date not null
);
create index on sprint(owner_id);
create index on sprint(stage, ends_on);
create index on sprint(created_at desc);

create table release (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'planned' check (stage in ('planned', 'testing', 'deployed', 'rolled_back')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  version text not null,
  product_id uuid not null,
  on_date date,
  changes text,
  rollback text
);
create index on release(owner_id);
create index on release(stage, on_date);
create index on release(created_at desc);

create table system (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'healthy' check (stage in ('healthy', 'slow', 'down')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  provider text,
  address text,
  uptime_pct numeric check (uptime_pct >= 0 and uptime_pct <= 100),
  last_backup_on date,
  depends_on text,
  security text
);
create index on system(owner_id);
create index on system(stage);
create index on system(created_at desc);

create table incident (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'open' check (stage in ('open', 'fixed', 'reviewed')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  system_id uuid,
  severity text check (severity in ('High', 'Critical', 'Low')),
  started_on date not null,
  minutes_down integer check (minutes_down >= 0),
  cause text,
  prevention text
);
create index on incident(owner_id);
create index on incident(stage);
create index on incident(created_at desc);

create table vendor (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'active' check (stage in ('active', 'on_hold')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  supplies text,
  contact text,
  phone text,
  email text,
  gstin text,
  state text,
  terms_days integer check (terms_days >= 0)
);
create index on vendor(owner_id);
create index on vendor(stage);
create index on vendor(created_at desc);

create table item (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'active' check (stage in ('active', 'discontinued')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  type text check (type in ('Book', 'Kit', 'Learning material', 'Merchandise')),
  sku text,
  vertical_id uuid,
  warehouse text,
  reorder_at integer check (reorder_at >= 0),
  reorder_qty integer check (reorder_qty >= 0),
  vendor_id uuid
);
create index on item(owner_id);
create index on item(stage);
create index on item(created_at desc);

create table need (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'asked' check (stage in ('asked', 'needed', 'allocated', 'packed', 'sent', 'arrived', 'delivered', 'cancelled')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text,
  school_id uuid not null,
  item_id uuid not null,
  qty integer not null check (qty >= 1),
  needed_on date not null,
  carrier text,
  tracking text,
  ship_cost bigint check (ship_cost >= 0),
  sent_on date,
  delivered_on date,
  received_by text,
  good_qty integer check (good_qty >= 0),
  deal_id uuid
);
create index on need(owner_id);
create index on need(stage, needed_on);
create index on need(created_at desc);

create table asset (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'in_stock' check (stage in ('in_stock', 'in_use', 'repair', 'retired')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  tag text,
  vertical_id uuid,
  holder_id uuid,
  value bigint check (value >= 0),
  bought_on date,
  warranty_till date
);
create index on asset(owner_id);
create index on asset(stage);
create index on asset(created_at desc);

create table subscription (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'active' check (stage in ('active', 'ended')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  vendor_id uuid,
  amount bigint not null check (amount >= 0),
  cycle text check (cycle in ('Monthly', 'Quarterly', 'Yearly')),
  next_on date not null,
  for_dept text check (for_dept in ('TECH', 'MKT', 'SALES', 'OPS', 'LND', 'LOGI', 'FIN', 'HR', 'LEAD')),
  vertical_id uuid,
  auto_renews boolean,
  bill_day integer check (bill_day >= 1 and bill_day <= 31)
);
create index on subscription(owner_id);
create index on subscription(stage, next_on);
create index on subscription(created_at desc);

create table filing (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'upcoming' check (stage in ('upcoming', 'preparing', 'filed')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  period text not null,
  due_on date not null,
  amount bigint check (amount >= 0),
  reference text,
  filed_on date
);
create index on filing(owner_id);
create index on filing(stage, due_on);
create index on filing(created_at desc);

create table candidate (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'applied' check (stage in ('applied', 'screening', 'shortlisted', 'interview', 'selected', 'offer', 'accepted', 'hired', 'on_hold', 'not_selected', 'withdrawn')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  role text not null,
  for_dept text check (for_dept in ('SALES', 'MKT', 'OPS', 'LOGI', 'LND', 'TECH', 'FIN', 'HR')),
  email text,
  phone text,
  source text,
  interview_on date,
  interviewer_id uuid,
  interview_notes text,
  start_on date
);
create index on candidate(owner_id);
create index on candidate(stage, interview_on);
create index on candidate(created_at desc);

create table paper (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'to_sign' check (stage in ('to_sign', 'to_verify', 'signed', 'verified', 'rejected', 'expired')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  person_id uuid not null,
  type text check (type in ('Offer letter', 'Appointment letter', 'Agreement', 'ID proof', 'Certificate', 'CV', 'Bank details', 'Declaration', 'Policy', 'Employment history', 'Other')),
  link text,
  issued_on date,
  expires_on date,
  reason text,
  checked_by uuid
);
create index on paper(owner_id);
create index on paper(stage, expires_on);
create index on paper(created_at desc);

create table review (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'self_view' check (stage in ('self_view', 'head_view', 'discussion', 'shared')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  person_id uuid not null,
  period text not null,
  due_on date,
  self_note text,
  manager_note text,
  agreed text,
  type text check (type in ('Quarterly', 'Probation', 'Monthly', 'Annual')),
  from_on date,
  to_on date,
  meet_on date,
  meet_notes text
);
create index on review(owner_id);
create index on review(stage, due_on);
create index on review(created_at desc);

create table course (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'planned' check (stage in ('planned', 'started', 'done')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  title text not null,
  person_id uuid not null,
  provider text,
  due_on date,
  cost bigint check (cost >= 0),
  learned text,
  skill text,
  mandatory boolean,
  evidence_link text,
  result text
);
create index on course(owner_id);
create index on course(stage, due_on);
create index on course(created_at desc);

create table holiday (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'set' check (stage in ('set')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  on_date date not null
);
create index on holiday(owner_id);
create index on holiday(stage);
create index on holiday(created_at desc);

create table vertical (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'active' check (stage in ('active', 'closed')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null
);
create index on vertical(owner_id);
create index on vertical(stage);
create index on vertical(created_at desc);

create table product (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  stage text not null default 'active' check (stage in ('active', 'retired')),
  owner_id uuid references person(id),
  created_by uuid references person(id),
  created_at timestamptz not null default hq_now(),
  updated_at timestamptz not null default hq_now(),
  closed_at timestamptz,
  rev integer not null default 1,
  sample boolean not null default false,
  name text not null,
  vertical_id uuid,
  type text check (type in ('Programme', 'Platform', 'Service', 'Event')),
  price bigint check (price >= 0),
  gst_pct numeric check (gst_pct >= 0 and gst_pct <= 100),
  about text
);
create index on product(owner_id);
create index on product(stage);
create index on product(created_at desc);

alter table school add foreign key (vertical_id) references vertical(id);
alter table school add foreign key (cs_id) references person(id);
alter table task add foreign key (school_id) references school(id);
create index on task(school_id);
alter table task add foreign key (deal_id) references deal(id);
create index on task(deal_id);
alter table deal add foreign key (school_id) references school(id);
create index on deal(school_id);
alter table deal add foreign key (product_id) references product(id);
create index on deal(product_id);
alter table deal add foreign key (campaign_id) references campaign(id);
create index on deal(campaign_id);
alter table visit add foreign key (school_id) references school(id);
create index on visit(school_id);
alter table visit add foreign key (deal_id) references deal(id);
create index on visit(deal_id);
alter table visit add foreign key (contact_id) references contact(id);
create index on visit(contact_id);
alter table contact add foreign key (school_id) references school(id);
create index on contact(school_id);
alter table quote add foreign key (deal_id) references deal(id);
create index on quote(deal_id);
alter table quote add foreign key (school_id) references school(id);
create index on quote(school_id);
alter table post add foreign key (campaign_id) references campaign(id);
create index on post(campaign_id);
alter table lead add foreign key (campaign_id) references campaign(id);
create index on lead(campaign_id);
alter table lead add foreign key (product_id) references product(id);
create index on lead(product_id);
alter table lead add foreign key (school_id) references school(id);
create index on lead(school_id);
alter table lead add foreign key (deal_id) references deal(id);
create index on lead(deal_id);
alter table adstat add foreign key (campaign_id) references campaign(id);
create index on adstat(campaign_id);
alter table launch add foreign key (school_id) references school(id);
create index on launch(school_id);
alter table launch add foreign key (deal_id) references deal(id);
create index on launch(deal_id);
alter table service add foreign key (school_id) references school(id);
create index on service(school_id);
alter table service add foreign key (product_id) references product(id);
create index on service(product_id);
alter table service add foreign key (deal_id) references deal(id);
create index on service(deal_id);
alter table issue add foreign key (school_id) references school(id);
create index on issue(school_id);
alter table issue add foreign key (product_id) references product(id);
create index on issue(product_id);
alter table issue add foreign key (sprint_id) references sprint(id);
create index on issue(sprint_id);
alter table opsvisit add foreign key (school_id) references school(id);
create index on opsvisit(school_id);
alter table commitment add foreign key (school_id) references school(id);
create index on commitment(school_id);
alter table feedback add foreign key (school_id) references school(id);
create index on feedback(school_id);
alter table risk add foreign key (school_id) references school(id);
create index on risk(school_id);
alter table compliance add foreign key (school_id) references school(id);
create index on compliance(school_id);
alter table compliance add foreign key (prev_id) references compliance(id);
create index on compliance(prev_id);
alter table content add foreign key (product_id) references product(id);
create index on content(product_id);
alter table content add foreign key (reviewer_id) references person(id);
alter table session add foreign key (school_id) references school(id);
create index on session(school_id);
alter table session add foreign key (deal_id) references deal(id);
create index on session(deal_id);
alter table feature add foreign key (product_id) references product(id);
create index on feature(product_id);
alter table feature add foreign key (release_id) references release(id);
create index on feature(release_id);
alter table release add foreign key (product_id) references product(id);
create index on release(product_id);
alter table incident add foreign key (system_id) references system(id);
create index on incident(system_id);
alter table item add foreign key (vertical_id) references vertical(id);
alter table item add foreign key (vendor_id) references vendor(id);
create index on item(vendor_id);
alter table need add foreign key (school_id) references school(id);
create index on need(school_id);
alter table need add foreign key (item_id) references item(id);
create index on need(item_id);
alter table need add foreign key (deal_id) references deal(id);
create index on need(deal_id);
alter table asset add foreign key (vertical_id) references vertical(id);
alter table asset add foreign key (holder_id) references person(id);
alter table subscription add foreign key (vendor_id) references vendor(id);
create index on subscription(vendor_id);
alter table subscription add foreign key (vertical_id) references vertical(id);
alter table candidate add foreign key (interviewer_id) references person(id);
alter table paper add foreign key (person_id) references person(id);
alter table paper add foreign key (checked_by) references person(id);
alter table review add foreign key (person_id) references person(id);
alter table course add foreign key (person_id) references person(id);
alter table product add foreign key (vertical_id) references vertical(id);
