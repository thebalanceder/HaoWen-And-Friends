-- Per-shop Telegram bots: a seller pastes their own BotFather token in Shop settings; the webhook for that
-- bot is /api/telegram/webhook/<shop id>. Run once on the live Supabase (SQL editor).
create table if not exists shop_bots (
  shop_id uuid primary key references shops(id) on delete cascade,
  bot_token text not null unique,           -- secret: server only, never sent to the browser
  bot_username text not null,
  bot_name text not null,
  webhook_secret text not null,
  created_at timestamptz not null default now()
);
alter table shop_bots enable row level security;  -- no policies: server (service role) only

-- Seller-edited bot texts (ask_name, welcome, menu_header, order_received); missing keys use the defaults.
alter table shops add column if not exists bot_texts jsonb not null default '{}';

-- update_ids are per bot, so the replay guard is keyed by bot ('' = shared bot, else the shop id).
alter table telegram_updates add column if not exists bot text not null default '';
alter table telegram_updates drop constraint if exists telegram_updates_pkey;
alter table telegram_updates add primary key (bot, update_id);
