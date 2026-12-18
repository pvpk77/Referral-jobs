-- Platform-owned accounts: exactly one of each.
create unique index accounts_one_platform_account
  on accounts (kind) where kind in ('platform_cash', 'platform_revenue', 'adjustment');
insert into accounts (kind, allow_negative) values
  ('platform_cash', true), ('platform_revenue', false), ('adjustment', true);

-- SAMPLE plans (INR). Replace with the client's real plan table.
insert into plans (name, price_paise, validity_months, campaign_limit) values
  ('Starter',  99900,   6, 5),
  ('Growth',   499900, 12, 20),
  ('Business', 1499900, 12, null);

create table topup_packs (
  id           uuid primary key default gen_random_uuid(),
  amount_paise bigint not null check (amount_paise > 0),
  active       boolean not null default true
);
insert into topup_packs (amount_paise) values (50000), (100000), (250000), (500000);

insert into settings (key, value) values ('min_topup_paise', '25000') on conflict do nothing;

create type payment_kind   as enum ('plan', 'upgrade', 'topup');
create type payment_status as enum ('created', 'paid', 'failed', 'review');
create table payment_orders (
  id                  uuid primary key default gen_random_uuid(),
  brand_id            uuid not null references users(id),
  kind                payment_kind not null,
  plan_id             uuid references plans(id),
  amount_paise        bigint not null check (amount_paise > 0),
  gateway_order_id    text not null unique,
  gateway_payment_id  text unique,
  status              payment_status not null default 'created',
  note                text,
  created_at          timestamptz not null default now(),
  paid_at             timestamptz
);
create index payment_orders_brand_idx on payment_orders (brand_id, created_at desc);
