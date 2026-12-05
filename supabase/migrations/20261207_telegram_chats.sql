-- Per-seller Telegram (#196): a customer who opens t.me/<bot>?start=<shop id> is linked to that shop,
-- and the webhook routes the chat's later messages there. Run once on the live Supabase (SQL editor).
create table if not exists telegram_chats (
  chat_id text primary key,
  shop_id uuid not null references shops(id) on delete cascade,
  linked_at timestamptz not null default now()
);
alter table telegram_chats enable row level security;  -- no policies: server (service role) only
