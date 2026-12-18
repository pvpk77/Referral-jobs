-- Every click on a tracking link. Raw rows are kept for 90 days, then pruned (see retention job).
create table view_events (
  id          bigint generated always as identity primary key,
  task_id     uuid not null references tasks(id),
  link_id     uuid not null references tracking_links(id),
  visitor_hash text not null,         -- salted hash of ip + user agent; raw ip is never stored
  country     text,
  is_bot      boolean not null default false,
  eligible    boolean not null default false,
  reason      text,                    -- why it was not eligible: bot, geo, duplicate, target_met, closed, invalid_range
  created_at  timestamptz not null default now()
);
create index view_events_task_idx on view_events (task_id, created_at);

-- One eligible view per visitor per task per day bucket (floor(epoch / 86400)).
create table view_dedupe (
  task_id      uuid   not null references tasks(id),
  visitor_hash text   not null,
  day_bucket   bigint not null,
  primary key (task_id, visitor_hash, day_bucket)
);

create type claim_status as enum ('pending', 'approved', 'rejected');
create table claims (
  id                 uuid primary key default gen_random_uuid(),
  task_id            uuid not null references tasks(id),
  creator_id         uuid not null references users(id),
  status             claim_status not null default 'pending',
  system_created     boolean not null default false,   -- true when the deadline passed and nobody asked
  delivered_views    int not null,
  target_views       int not null,
  requested_at       timestamptz not null default now(),
  decided_by         uuid references users(id),
  decided_at         timestamptz,
  delivery_pct       int,
  reward_paise       bigint,       -- final amount credited to the creator
  charge_paise       bigint,       -- final amount charged to the brand
  reason             text
);
create unique index claims_one_open_per_task on claims (task_id) where status = 'pending';

alter table brand_profiles add column payout_encrypted text;
alter table creator_profiles add column leaderboard_opt_out boolean not null default false;

alter table redemption_requests
  add column decided_by uuid references users(id),
  add column decided_at timestamptz,
  add column reason text,
  add column payout_reference text,
  add column paid_at timestamptz,
  add column payout_snapshot text;   -- encrypted copy of the details used, so later edits cannot change what was paid

create type ticket_status as enum ('open', 'answered', 'closed');
create table tickets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id),
  subject    text not null,
  status     ticket_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table ticket_messages (
  id         bigint generated always as identity primary key,
  ticket_id  uuid not null references tickets(id),
  author_id  uuid not null references users(id),
  body       text not null,
  created_at timestamptz not null default now()
);

insert into settings (key, value) values
  ('allowed_countries', '["IN"]'),
  ('visitor_salt', '"change-me-in-production"')
on conflict do nothing;
