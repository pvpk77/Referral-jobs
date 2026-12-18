-- ReferralJobs core schema. All money is integer paise (INR). Rules live in the database.
create extension if not exists citext;

create type user_role   as enum ('creator', 'brand', 'admin');
create type user_status as enum ('pending', 'approved', 'rejected', 'suspended');

create table users (
  id            uuid primary key default gen_random_uuid(),
  role          user_role   not null,
  email         citext      not null unique,
  phone         text,
  password_hash text        not null,
  status        user_status not null default 'pending',
  display_name  text        not null,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------- ledger
create type account_kind as enum (
  'brand_wallet',       -- credits a brand can spend
  'campaign_hold',      -- budget held for one campaign
  'creator_wallet',     -- approved earnings a creator can redeem
  'redemption_hold',    -- money reserved for an open redemption request
  'platform_revenue',   -- plan sales and kept margin
  'platform_cash',      -- external money in and out (gateway, bank); may go negative
  'adjustment'          -- admin corrections; may go negative
);

create table accounts (
  id             uuid primary key default gen_random_uuid(),
  kind           account_kind not null,
  owner_user_id  uuid references users(id),
  campaign_id    uuid,
  balance_paise  bigint not null default 0,
  allow_negative boolean not null default false,
  created_at     timestamptz not null default now(),
  -- balances of customer accounts can never go below zero: overspending is impossible
  constraint accounts_no_overdraft check (allow_negative or balance_paise >= 0)
);
create unique index accounts_one_wallet_per_user
  on accounts (owner_user_id, kind)
  where kind in ('brand_wallet', 'creator_wallet', 'redemption_hold');
create unique index accounts_one_hold_per_campaign
  on accounts (campaign_id) where kind = 'campaign_hold';

create type ledger_txn_kind as enum (
  'plan_purchase', 'topup', 'campaign_hold', 'hold_release', 'spend',
  'reward_credit', 'redemption_hold', 'payout', 'refund', 'adjustment'
);

create table ledger_transactions (
  id              uuid primary key default gen_random_uuid(),
  kind            ledger_txn_kind not null,
  idempotency_key text not null unique,
  reference       jsonb not null default '{}',
  note            text,
  created_by      uuid references users(id),
  created_at      timestamptz not null default now()
);

create table ledger_entries (
  id             bigint generated always as identity primary key,
  transaction_id uuid   not null references ledger_transactions(id),
  account_id     uuid   not null references accounts(id),
  amount_paise   bigint not null check (amount_paise <> 0), -- change in the account's balance
  created_at     timestamptz not null default now()
);
create index ledger_entries_account_idx on ledger_entries (account_id, id);
create index ledger_entries_txn_idx on ledger_entries (transaction_id);

-- balances are only ever changed by inserting entries
create function ledger_apply_entry() returns trigger language plpgsql as $$
begin
  update accounts set balance_paise = balance_paise + new.amount_paise where id = new.account_id;
  return new;
end $$;
create trigger ledger_entries_apply after insert on ledger_entries
  for each row execute function ledger_apply_entry();

-- entries are immutable
create function ledger_block_change() returns trigger language plpgsql as $$
begin
  raise exception 'ledger rows are immutable';
end $$;
create trigger ledger_entries_immutable before update or delete on ledger_entries
  for each row execute function ledger_block_change();
create trigger ledger_transactions_immutable before update or delete on ledger_transactions
  for each row execute function ledger_block_change();

-- every transaction must balance to zero, checked when the database transaction commits
create function ledger_check_balanced() returns trigger language plpgsql as $$
declare total bigint; n int;
begin
  select coalesce(sum(amount_paise), 0), count(*) into total, n
    from ledger_entries where transaction_id = new.transaction_id;
  if total <> 0 then
    raise exception 'ledger transaction % is not balanced (sum %)', new.transaction_id, total;
  end if;
  if n < 2 then
    raise exception 'ledger transaction % needs at least two entries', new.transaction_id;
  end if;
  return null;
end $$;
create constraint trigger ledger_entries_balanced after insert on ledger_entries
  deferrable initially deferred for each row execute function ledger_check_balanced();

-- ---------------------------------------------------------------- plans
create table plans (
  id               uuid primary key default gen_random_uuid(),
  name             text   not null unique,
  price_paise      bigint not null check (price_paise > 0),  -- price = credit
  validity_months  int    not null check (validity_months > 0),
  campaign_limit   int check (campaign_limit > 0),            -- null = unlimited
  active           boolean not null default true
);

create type subscription_status as enum ('active', 'expired', 'upgraded');
create table subscriptions (
  id              uuid primary key default gen_random_uuid(),
  brand_id        uuid not null references users(id),
  plan_id         uuid not null references plans(id),
  status          subscription_status not null default 'active',
  campaigns_used  int  not null default 0 check (campaigns_used >= 0),
  starts_at       timestamptz not null default now(),
  expires_at      timestamptz not null
);
-- only one active plan per brand
create unique index subscriptions_one_active_per_brand
  on subscriptions (brand_id) where status = 'active';

-- ---------------------------------------------------------------- campaigns and tasks
create type campaign_status as enum ('draft','submitted','approved','rejected','live','completed','cancelled');
create table campaigns (
  id             uuid primary key default gen_random_uuid(),
  brand_id       uuid not null references users(id),
  subscription_id uuid not null references subscriptions(id),
  title          text not null,
  target_url     text not null,
  views_target   int  not null check (views_target > 0),
  budget_paise   bigint not null check (budget_paise > 0),
  status         campaign_status not null default 'submitted',
  rejection_reason text,
  created_at     timestamptz not null default now()
);

create type task_status as enum ('posted','assigned','in_progress','target_reached','claim_requested','approved','rejected','expired','cancelled');
create table tasks (
  id               uuid primary key default gen_random_uuid(),
  campaign_id      uuid not null references campaigns(id),
  views_target     int    not null check (views_target > 0),
  reward_paise     bigint not null check (reward_paise >= 0),
  min_delivery_pct int    not null default 30 check (min_delivery_pct between 0 and 100),
  deadline_at      timestamptz not null,
  status           task_status not null default 'posted'
);

create type assignment_status as enum ('active','completed','cancelled');
create table task_assignments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references tasks(id),
  creator_id  uuid not null references users(id),
  status      assignment_status not null default 'active',
  created_at  timestamptz not null default now()
);
-- a task can never have two active creators
create unique index task_assignments_one_active_per_task
  on task_assignments (task_id) where status = 'active';

-- ---------------------------------------------------------------- redemptions
create type redemption_status as enum ('open','approved','paid','rejected','failed');
create table redemption_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id),
  amount_paise  bigint not null check (amount_paise > 0), -- minimum amount is a setting enforced in the app
  status        redemption_status not null default 'open',
  created_at    timestamptz not null default now()
);
-- one open request per user until it is approved or rejected
create unique index redemption_one_open_per_user
  on redemption_requests (user_id) where status = 'open';
