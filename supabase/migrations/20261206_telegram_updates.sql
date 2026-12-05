-- Telegram webhook replay guard: remember each update_id so a redelivered update is handled once.
-- Run once on the live Supabase (SQL editor).
create table if not exists telegram_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);
alter table telegram_updates enable row level security;  -- no policies: server (service role) only
