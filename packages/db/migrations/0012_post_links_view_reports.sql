-- Creators post on Instagram, YouTube and similar. Views there cannot be counted by our link, so the creator
-- adds the post's link and reports its view count with a screenshot; admin approves, edits or sets it directly.
-- tasks.eligible_views stays the one number every screen and payment uses: link views plus approved reported views.
alter table tasks add column reported_views int not null default 0;

create table task_posts (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references tasks(id) on delete cascade,
  creator_id  uuid not null references users(id),
  url         text not null,
  platform    text,
  created_at  timestamptz not null default now(),
  unique (task_id, url)
);

create table view_reports (
  id             uuid primary key default gen_random_uuid(),
  task_id        uuid not null references tasks(id) on delete cascade,
  creator_id     uuid not null references users(id),
  submitted_by   uuid not null references users(id),
  views          int not null check (views >= 0),
  proof_key      text references uploads(key),
  note           text,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_views int,
  decided_by     uuid references users(id),
  decided_at     timestamptz,
  reason         text,
  created_at     timestamptz not null default now()
);
create unique index view_reports_one_pending on view_reports (task_id) where status = 'pending';
create index view_reports_task_idx on view_reports (task_id, created_at desc);

alter table uploads drop constraint if exists uploads_kind_check;
alter table uploads add constraint uploads_kind_check check (kind in ('avatar', 'campaign', 'proof'));

-- No GST or TDS: payments get a plain receipt. Old tax settings go; receipts start with CP.
delete from settings where key in ('gst_rate_pct', 'platform_gstin', 'platform_state_code');
update settings set value = '"CP"' where key = 'invoice_prefix' and value = '"RJ"';
update settings set value = '"CreatorPayin"' where key = 'platform_legal_name' and value = '"ReferralJobs (sample company name)"';

-- Dashboard colour theme, chosen by each person. Green is the default.
alter table users add column theme text not null default 'green' check (theme in ('green', 'purple', 'blue'));
