-- sessions, profiles, audit log and settings

create table sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  token_hash  text not null unique,           -- sha256 of the cookie token; the token itself is never stored
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index sessions_user_idx on sessions (user_id);

-- creator profile, filled at registration and reviewed by admin
create table creator_profiles (
  user_id        uuid primary key references users(id) on delete cascade,
  city           text,
  languages      text[] not null default '{}',
  niches         text[] not null default '{}',
  channels       jsonb  not null default '[]',   -- [{platform, url, followers, proofUrl}]
  avg_views      int,
  audience_notes text,
  pan_encrypted  text,                           -- AES-256-GCM, key outside the database
  payout_encrypted text,                         -- bank or UPI details, encrypted
  profile_strength int not null default 0 check (profile_strength between 0 and 100),
  reliability_score int not null default 70 check (reliability_score between 0 and 100)
);

-- brand profile, reviewed by admin
create table brand_profiles (
  user_id        uuid primary key references users(id) on delete cascade,
  business_name  text not null,
  business_type  text,
  contact_name   text,
  website        text,
  gstin          text,
  address        text,
  verification_notes text
);

create table audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references users(id),
  action      text not null,
  entity      text not null,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  reason      text,
  created_at  timestamptz not null default now()
);
create index audit_log_entity_idx on audit_log (entity, entity_id);
create trigger audit_log_immutable before update or delete on audit_log
  for each row execute function ledger_block_change();

-- editable platform settings (minimum redemption, default minimum delivery percent, window days, ...)
create table settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  uuid references users(id),
  updated_at  timestamptz not null default now()
);
insert into settings(key, value) values
  ('min_creator_redemption_paise', '50000'),
  ('min_brand_refund_paise', '100000'),
  ('default_min_delivery_pct', '30'),
  ('settlement_window_start_day', '24'),
  ('settlement_window_end_day', '25');
