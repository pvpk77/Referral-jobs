-- Empties the site for a fresh test: every brand, creator, campaign, task, payment, wallet, ticket and log goes.
-- Kept: admin accounts (and their sign-in), settings, plans and top-up amounts. Run through deploy/reset-data.sh.
begin;
truncate view_events, view_dedupe, view_reports, task_posts, tracking_links, claims, task_assignments, tasks,
  campaign_preferred_creators, brand_saved_creators, campaigns, subscriptions, redemption_requests,
  invoices, payment_orders, invoice_counters, ticket_messages, tickets, notifications, password_resets, email_codes,
  ledger_entries, ledger_transactions, audit_log, creator_profiles, brand_profiles;
delete from accounts where kind not in ('platform_cash', 'platform_revenue', 'adjustment');
update accounts set balance_paise = 0;
update settings set updated_by = null where updated_by in (select id from users where role <> 'admin');
delete from sessions where user_id in (select id from users where role <> 'admin');
delete from uploads where user_id in (select id from users where role <> 'admin');
delete from users where role <> 'admin';
commit;
select (select count(*) from users) as admins_kept, (select count(*) from campaigns) as campaigns, (select count(*) from accounts) as platform_accounts;
