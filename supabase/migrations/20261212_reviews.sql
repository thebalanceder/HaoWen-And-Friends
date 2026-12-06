-- Reviews (Tee, run 7): after the seller sends the Collected notice through Telegram, the bot asks once for 1-5 stars
-- and an optional comment. One row per order, so it is never asked twice. Stars null = asked, not answered (or skipped).
create table if not exists reviews (
  order_id uuid primary key references orders(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  stars int check (stars between 1 and 5),
  comment text,
  asked_at timestamptz not null default now(),
  answered_at timestamptz
);
alter table reviews enable row level security;
drop policy if exists own on reviews;
create policy own on reviews for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
