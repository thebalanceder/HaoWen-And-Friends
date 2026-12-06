-- Which Telegram bot a customer last wrote to ('shared' or 'own'), so status notices and replies go back through
-- that bot even after the seller connects or drops their own bot. Null: not on Telegram, or not seen since.
alter table customers add column if not exists telegram_bot text check (telegram_bot in ('shared','own'));
