-- Record when and to which version of the terms each account agreed at registration.
alter table users add column terms_accepted_at timestamptz, add column terms_version text;
