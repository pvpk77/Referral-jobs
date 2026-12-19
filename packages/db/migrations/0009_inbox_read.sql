-- In-app inbox: the same notification rows that become emails are also shown in the bell.
alter table notifications add column read_at timestamptz;
create index notifications_unread_idx on notifications (user_id) where read_at is null;

-- People can turn email off. The bell keeps working; password and security mail is always sent.
alter table users add column email_notifications boolean not null default true;
alter table notifications drop constraint notifications_status_check;
alter table notifications add constraint notifications_status_check check (status in ('queued','sent','failed','skipped'));
