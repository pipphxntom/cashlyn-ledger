create table if not exists ledger_accounts (
  id text primary key,
  phone text not null unique,
  name text not null default '',
  company text not null default '',
  plan text not null default 'free',
  plan_since timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists ledger_otp (
  id text primary key,
  phone text not null,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists ledger_otp_phone_created on ledger_otp (phone, created_at desc);

create table if not exists ledger_sessions (
  token_hash text primary key,
  account_id text not null references ledger_accounts (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists ledger_signup_tickets (
  token_hash text primary key,
  phone text not null,
  expires_at timestamptz not null
);

create table if not exists ledger_plan_requests (
  id text primary key,
  account_id text not null references ledger_accounts (id),
  created_at timestamptz not null default now()
);
