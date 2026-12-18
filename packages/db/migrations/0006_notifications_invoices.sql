-- Email notifications (transactional outbox) and GST invoices.

create table notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references users(id) on delete cascade,
  template    text not null,
  data        jsonb not null default '{}',
  status      text not null default 'queued' check (status in ('queued','sent','failed')),
  attempts    int  not null default 0,
  last_error  text,
  next_try_at timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index notifications_due_idx on notifications (next_try_at) where status = 'queued';
create index notifications_user_idx on notifications (user_id, created_at desc);

-- Gap-free invoice numbers per financial year (April to March).
create table invoice_counters (
  fy   text primary key,
  last int not null default 0
);

create table invoices (
  id               uuid primary key default gen_random_uuid(),
  invoice_no       text not null unique,
  payment_order_id uuid not null unique references payment_orders(id),
  brand_id         uuid not null references users(id),
  issued_at        timestamptz not null default now(),
  description      text not null,
  hsn_sac          text not null default '998361',
  gst_rate_pct     numeric(5,2) not null,
  taxable_paise    bigint not null,
  cgst_paise       bigint not null default 0,
  sgst_paise       bigint not null default 0,
  igst_paise       bigint not null default 0,
  total_paise      bigint not null,
  supply_type      text not null check (supply_type in ('intra_state','inter_state')),
  -- Snapshot of both parties at the time of issue, so later profile edits never change an issued invoice.
  seller           jsonb not null,
  buyer            jsonb not null,
  check (taxable_paise + cgst_paise + sgst_paise + igst_paise = total_paise)
);
create index invoices_brand_idx on invoices (brand_id, issued_at desc);

-- SAMPLE values: replace with the client's real business details in the admin settings screen.
insert into settings(key, value) values
  ('gst_rate_pct', '18'),
  ('platform_legal_name', '"ReferralJobs (sample company name)"'),
  ('platform_gstin', '"29AAAAA0000A1Z5"'),
  ('platform_state_code', '"29"'),
  ('platform_address', '"Sample address, Bengaluru, Karnataka 560001"'),
  ('invoice_prefix', '"RJ"')
on conflict (key) do nothing;
