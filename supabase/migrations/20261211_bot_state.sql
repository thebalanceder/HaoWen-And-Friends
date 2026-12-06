-- What the bot is waiting for from this Telegram customer, e.g. 'cancel:<order id>' after "Cancel 2 × Karipap? Yes / No".
-- Null: nothing pending. Server only (the webhook); cleared on the customer's next message.
alter table customers add column if not exists bot_state text;
