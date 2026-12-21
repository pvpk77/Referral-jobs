-- Brands browse verified creators and say whom they would like for a campaign. Admin still decides.
alter table creator_profiles add column listed boolean not null default true;  -- creator can hide from the directory

create table brand_saved_creators (
  brand_id   uuid not null references users(id) on delete cascade,
  creator_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (brand_id, creator_id)
);

create table campaign_preferred_creators (
  campaign_id uuid not null references campaigns(id) on delete cascade,
  creator_id  uuid not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (campaign_id, creator_id)
);
