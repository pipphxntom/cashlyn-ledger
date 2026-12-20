alter table ledger_accounts add column if not exists email text;

alter table ledger_signup_tickets add column if not exists email text;

create index if not exists ledger_accounts_email on ledger_accounts (email);
