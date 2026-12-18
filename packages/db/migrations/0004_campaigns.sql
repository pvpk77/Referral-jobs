alter table campaigns
  add column category text,
  add column description text,
  add column decided_by uuid references users(id),
  add column decided_at timestamptz;

alter table tasks
  add column eligible_views int not null default 0 check (eligible_views >= 0),
  add column created_at timestamptz not null default now();
create unique index tasks_one_per_campaign on tasks (campaign_id);

-- One public tracking link per assignment. The code is what appears in /r/:code.
create table tracking_links (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique references task_assignments(id),
  code          text not null unique,
  created_at    timestamptz not null default now()
);

insert into settings (key, value) values
  ('min_views_target', '500'),
  ('min_paise_per_1000_views', '10000'),       -- budget floor: ₹100 per 1,000 views (sample)
  ('suggested_paise_per_1000_views', '15000'), -- suggested budget: ₹150 per 1,000 views (sample)
  ('max_active_tasks_per_creator', '3')
on conflict do nothing;
