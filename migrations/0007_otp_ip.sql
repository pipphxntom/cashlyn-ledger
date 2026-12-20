alter table ledger_otp add column if not exists ip_hash text;
alter table ledger_funnel add column if not exists ip_hash text;

create index if not exists ledger_otp_ip_created on ledger_otp (ip_hash, created_at desc);
create index if not exists ledger_funnel_ip_created on ledger_funnel (ip_hash, created_at desc);

