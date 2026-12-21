-- Sign up first, verify later.
-- 1. An email code proves the address before the first sign-in.
-- 2. Unapproved people can sign in and look around; they send a verification form when ready.
alter table users add column email_verified_at timestamptz;
alter table users add column verification_submitted_at timestamptz;
alter table users add column avatar_key text;
-- Everyone who signed up before this change registered with full details: keep them working.
update users set email_verified_at = created_at;
update users set verification_submitted_at = created_at where role <> 'admin';

create table email_codes (
  id          bigserial primary key,
  user_id     uuid not null references users(id) on delete cascade,
  code_hash   text not null,
  expires_at  timestamptz not null,
  attempts    int not null default 0,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index email_codes_user_idx on email_codes (user_id, created_at desc);

-- Wallets exist from sign-up, so a browsing brand sees ₹0 instead of an error.
insert into accounts (kind, owner_user_id)
  select 'brand_wallet', id from users where role = 'brand' on conflict do nothing;
insert into accounts (kind, owner_user_id)
  select k, u.id from users u cross join (values ('creator_wallet'::account_kind), ('redemption_hold'::account_kind)) v(k) where u.role = 'creator' on conflict do nothing;

-- Uploaded pictures: profile photos, brand logos, campaign images.
create table uploads (
  key         text primary key,
  user_id     uuid not null references users(id) on delete cascade,
  kind        text not null check (kind in ('avatar','campaign')),
  bytes       int not null,
  created_at  timestamptz not null default now()
);
alter table campaigns add column image_key text references uploads(key);
-- Accounts made directly (admins, scripts) count as confirmed; sign-up inserts null explicitly.
alter table users alter column email_verified_at set default now();
