-- KedaiAgent schema. Source: docs/spec/04-Backend-Schema.md + SPEC.md "Schema changes".
-- Shared contract: changes only through B1. RLS + seed come in P03.

create extension if not exists pg_trgm;     -- similarity() for similarReplies (P33); built in on Supabase

create table shops (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,                       -- null for demo shops
  name text not null,
  business_type text not null check (business_type in ('made_to_order','sell_from_stock')),
  is_demo boolean not null default false,
  language text not null default 'ms',      -- ms | en (UI labels)
  tone_examples text[] not null default '{}',
  facts text[] not null default '{}',       -- short seller facts for drafts: pickup place, halal, payment, min order (P28)
  status text not null default 'open' check (status in ('open','full','closed')), -- Buka / Penuh malam ini / Tutup (#140)
  unanswered_hours int not null default 3,
  lead_time_days int not null default 1,
  telegram_enabled boolean not null default false,
  bot_texts jsonb not null default '{}',    -- seller-edited Telegram bot texts; missing keys use the defaults
  expires_at timestamptz,                   -- demo copies only
  created_at timestamptz not null default now()
);

create table items (                        -- menu / products
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  name text not null,
  aliases text[] not null default '{}',     -- "sm", "seri muka", "kuih seri muka"
  unit text not null default 'unit',        -- kotak, keping, pcs, helai
  price numeric(10,2) not null check (price >= 0),
  unit_cost numeric(10,2),                  -- buy-in price (stock) or computed from recipe
  stock_qty int,                            -- sell_from_stock only
  low_stock_at int,
  daily_capacity int,                       -- made_to_order, optional (F11)
  active boolean not null default true,
  photo_path text                           -- menu photo in the private Storage bucket item-photos
);

create table ingredients (                  -- made_to_order only
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  name text not null,
  buy_unit text not null,                   -- tin, kg, pek
  cost_per_buy_unit numeric(10,2) not null,
  in_pantry numeric(10,3) not null default 0
);

create table recipe_lines (                 -- how much of each ingredient ONE item unit uses
  item_id uuid not null references items(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  qty_per_unit numeric(10,4) not null check (qty_per_unit > 0),
  primary key (item_id, ingredient_id)
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  display_name text not null,
  channel text not null check (channel in ('paste','screenshot','export','simulator','telegram','form')),
  phone text,                               -- for wa.me links, nullable
  email text,                               -- from the Google Form CSV, for order-tracker notices
  track_token uuid not null default gen_random_uuid() unique, -- customer's /track/<token> link to their orders
  channel_ref text,                         -- telegram chat.id, or the name in a chat export
  bot_state text,                           -- what the bot waits for from this customer, e.g. 'cancel:<order id>'
  telegram_bot text check (telegram_bot in ('shared','own')), -- the bot the customer last wrote to; replies go back through it
  created_at timestamptz not null default now(),
  unique (shop_id, channel, channel_ref)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  channel text not null check (channel in ('paste','screenshot','export','simulator','telegram','form')),
  text text,
  image_path text,                          -- Supabase Storage path (slips, photos)
  sent_at timestamptz not null,             -- time on the customer's side
  label text check (label in ('order','change','cancel','payment','question','complaint','other')),
  label_by text check (label_by in ('ai','seller')),
  ai_json jsonb,                            -- validated AI output; needs_review reason + candidate order ids
  status text not null default 'new'
    check (status in ('new','processed','needs_review','ai_paused','queued','draft','sent','discarded','failed')),
  reply_to uuid references messages(id),    -- outgoing reply → the message it answers
  created_at timestamptz not null default now()
);
create index on messages (shop_id, customer_id, sent_at desc);
create index on messages using gin (text gin_trgm_ops); -- trigram search on incoming text (P33)

create table orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id),
  pickup_at timestamptz,
  payment_method text check (payment_method in ('cod','transfer')),
  status text not null default 'open'
    check (status in ('open','over_capacity','done','cancelled')),  -- done = collected
  pay_status text not null default 'unpaid' check (pay_status in ('unpaid','paid','check')),
  source_message_id uuid references messages(id),
  changed boolean not null default false,
  stage text not null default 'received' check (stage in ('received','preparing','ready')), -- tracker; live orders only
  track_token uuid not null default gen_random_uuid() unique, -- public /track/<token> page
  created_at timestamptz not null default now()
);

create table order_lines (
  order_id uuid not null references orders(id) on delete cascade,
  item_id uuid not null references items(id),
  qty int not null check (qty > 0),
  unit_price numeric(10,2) not null,        -- copied from items.price at order time
  primary key (order_id, item_id)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id),
  order_id uuid references orders(id),
  message_id uuid references messages(id),
  amount numeric(10,2),
  reference text,
  paid_on date,
  image_hash text,                          -- sha256 of slip image, for duplicates
  result text not null check (result in ('matched','mismatch','duplicate','unmatched')),
  created_at timestamptz not null default now()
);

create table activity_log (                 -- append-only; undo = new row
  id bigint generated always as identity primary key,
  shop_id uuid not null references shops(id) on delete cascade,
  actor text not null,                      -- ai | seller | system
  kind text not null,                       -- order_created, order_changed, order_cancelled, payment_matched,
                                            -- label_changed, reply_sent, settings_saved, undo
  entity text not null,                     -- orders | payments | messages | shops | items
  entity_id uuid,
  before jsonb,
  after jsonb,
  undoes bigint references activity_log(id),
  created_at timestamptz not null default now()
);

create table chat_imports (
  shop_id uuid not null references shops(id) on delete cascade,
  chat_name text not null,
  last_message_at timestamptz not null,
  primary key (shop_id, chat_name)
);

create table ai_calls (                     -- P30: one row per ILMU call (cost + latency)
  id bigint generated always as identity primary key,
  shop_id uuid not null references shops(id) on delete cascade,
  message_id uuid references messages(id) on delete set null,  -- null: screenshot read (before any message exists)
  model text not null,
  prompt_tokens int not null default 0,
  completion_tokens int not null default 0,
  ms int not null,
  outcome text not null check (outcome in ('ok','paused','invalid')),
  created_at timestamptz not null default now()
);
create index on ai_calls (shop_id, created_at);

create table telegram_updates (             -- webhook update_ids already handled; Telegram redelivers on timeouts
  bot text not null default '',             -- '' = shared bot, else the shop id of its own bot
  update_id bigint not null,
  received_at timestamptz not null default now(),
  primary key (bot, update_id)
);

create table telegram_chats (               -- which shop a Telegram chat belongs to, set by the seller's t.me link
  chat_id text primary key,
  shop_id uuid not null references shops(id) on delete cascade,
  linked_at timestamptz not null default now()
);

create table shop_bots (                    -- a shop's own Telegram bot (token from BotFather)
  shop_id uuid primary key references shops(id) on delete cascade,
  bot_token text not null unique,           -- secret: server only
  bot_username text not null,
  bot_name text not null,
  webhook_secret text not null,
  created_at timestamptz not null default now()
);

create table setup_sessions (               -- F17; nothing else is written until Save
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id),        -- set on Save
  transcript jsonb not null default '[]',
  draft jsonb not null default '{}',
  saved_at timestamptz
);

-- Rules enforced by the database (04 §2)
create unique index on activity_log (undoes);  -- a row can be undone once
create index on payments (shop_id, image_hash); -- duplicate slip lookup
revoke update, delete on activity_log from anon, authenticated;

create view real_messages with (security_invoker = true) as  -- simulated messages never count; RLS of the caller applies
  select * from messages where channel <> 'simulator';

-- ── RLS (P03): a user sees and writes only rows of shops they own ──────────────
-- Demo templates (owner_user_id null) are visible to nobody but the service role.
create function is_shop_owner(sid uuid) returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from shops where id = sid and owner_user_id = auth.uid()) $$;

alter table shops          enable row level security;
alter table telegram_updates enable row level security;  -- no policies: server (service role) only
alter table telegram_chats enable row level security;    -- no policies: server (service role) only
alter table shop_bots      enable row level security;    -- no policies: server (service role) only
alter table items          enable row level security;
alter table ingredients    enable row level security;
alter table recipe_lines   enable row level security;
alter table customers      enable row level security;
alter table messages       enable row level security;
alter table orders         enable row level security;
alter table order_lines    enable row level security;
alter table payments       enable row level security;
alter table activity_log   enable row level security;
alter table chat_imports   enable row level security;
alter table setup_sessions enable row level security;
alter table ai_calls       enable row level security;

create policy own on shops for all
  using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy own on items          for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on ingredients    for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on customers      for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on messages       for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on orders         for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on payments       for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));

-- Reviews: asked once per order after the Collected notice goes out through Telegram; stars null = not answered
create table reviews (
  order_id uuid primary key references orders(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  stars int check (stars between 1 and 5),
  comment text,
  asked_at timestamptz not null default now(),
  answered_at timestamptz
);
alter table reviews enable row level security;
create policy own on reviews for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on activity_log   for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on chat_imports   for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on ai_calls       for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
-- shortcut: an unsaved setup session (shop_id null) is reachable only via the service role; add an owner column if F17 needs user access before Save.
create policy own on setup_sessions for all using (is_shop_owner(shop_id)) with check (is_shop_owner(shop_id));
create policy own on recipe_lines for all
  using (is_shop_owner((select shop_id from items where id = item_id)))
  with check (is_shop_owner((select shop_id from items where id = item_id)));
create policy own on order_lines for all
  using (is_shop_owner((select shop_id from orders where id = order_id)))
  with check (is_shop_owner((select shop_id from orders where id = order_id)));

-- Realtime (#59): Inbox subscribes to new messages; RLS above still filters rows.
-- Guarded: idempotent, and skipped where the publication doesn't exist (PGlite tests).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table messages;
  end if;
end $$;

-- ── clone_demo_shop (P03, for B4's Try demo) ────────────────────────────────────
-- Copies every demo template shop (is_demo, no owner) with all its rows to user_id,
-- expiring in 24h. Timestamps shift by the template's age so "tomorrow" stays tomorrow;
-- pickups shift by whole MYT days only, so a 10:00 pickup stays 10:00.
-- Each pickup keeps its day offset from the template's creation day (seed: all tomorrow), so
-- clones show pickups only on tomorrow. No clamp: a template order seeded N days out stays N days out.
-- Returns the new shop ids. A signed-in user may clone only for themself.
create function clone_demo_shop(user_id uuid) returns setof uuid
  language plpgsql security definer set search_path = public as $$
declare
  salt text := gen_random_uuid()::text;  -- fresh ids on every call
  src record;
  d interval;
  days int;  -- template age in whole Asia/Kuala_Lumpur calendar days
begin
  if auth.uid() is not null and auth.uid() <> user_id then
    raise exception 'clone_demo_shop: can only clone for yourself';
  end if;

  for src in select * from shops where is_demo and owner_user_id is null order by name loop
    d := now() - src.created_at;
    days := (now() at time zone 'Asia/Kuala_Lumpur')::date - (src.created_at at time zone 'Asia/Kuala_Lumpur')::date;

    insert into shops (id, owner_user_id, name, business_type, is_demo, language, tone_examples, facts,
                       unanswered_hours, lead_time_days, telegram_enabled, expires_at, created_at)
    values (md5(src.id::text || salt)::uuid, user_id, src.name, src.business_type, true, src.language,
            src.tone_examples, src.facts, src.unanswered_hours, src.lead_time_days, false, now() + interval '24 hours', now());

    insert into items (id, shop_id, name, aliases, unit, price, unit_cost, stock_qty, low_stock_at, daily_capacity, active)
    select md5(id::text || salt)::uuid, md5(shop_id::text || salt)::uuid, name, aliases, unit, price, unit_cost,
           stock_qty, low_stock_at, daily_capacity, active
    from items where shop_id = src.id;

    insert into ingredients (id, shop_id, name, buy_unit, cost_per_buy_unit, in_pantry)
    select md5(id::text || salt)::uuid, md5(shop_id::text || salt)::uuid, name, buy_unit, cost_per_buy_unit, in_pantry
    from ingredients where shop_id = src.id;

    insert into recipe_lines (item_id, ingredient_id, qty_per_unit)
    select md5(r.item_id::text || salt)::uuid, md5(r.ingredient_id::text || salt)::uuid, r.qty_per_unit
    from recipe_lines r join items i on i.id = r.item_id where i.shop_id = src.id;

    insert into customers (id, shop_id, display_name, channel, phone, channel_ref, created_at)
    select md5(id::text || salt)::uuid, md5(shop_id::text || salt)::uuid, display_name, channel, phone, channel_ref, created_at + d
    from customers where shop_id = src.id;

    insert into messages (id, shop_id, customer_id, direction, channel, text, image_path, sent_at, label, label_by,
                          ai_json, status, reply_to, created_at)
    select md5(id::text || salt)::uuid, md5(shop_id::text || salt)::uuid, md5(customer_id::text || salt)::uuid,
           direction, channel, text, image_path, sent_at + d, label, label_by, ai_json, status,
           md5(reply_to::text || salt)::uuid, created_at + d
    from messages where shop_id = src.id
    order by reply_to nulls first;  -- replies after the messages they answer

    insert into orders (id, shop_id, customer_id, pickup_at, payment_method, status, pay_status, source_message_id, changed, created_at)
    select md5(id::text || salt)::uuid, md5(shop_id::text || salt)::uuid, md5(customer_id::text || salt)::uuid,
           ((pickup_at at time zone 'Asia/Kuala_Lumpur') + make_interval(days => days)) at time zone 'Asia/Kuala_Lumpur',
           payment_method, status, pay_status, md5(source_message_id::text || salt)::uuid, changed, created_at + d
    from orders where shop_id = src.id;

    insert into order_lines (order_id, item_id, qty, unit_price)
    select md5(l.order_id::text || salt)::uuid, md5(l.item_id::text || salt)::uuid, l.qty, l.unit_price
    from order_lines l join orders o on o.id = l.order_id where o.shop_id = src.id;

    insert into payments (id, shop_id, customer_id, order_id, message_id, amount, reference, paid_on, image_hash, result, created_at)
    select md5(id::text || salt)::uuid, md5(shop_id::text || salt)::uuid, md5(customer_id::text || salt)::uuid,
           md5(order_id::text || salt)::uuid, md5(message_id::text || salt)::uuid, amount, reference,
           (paid_on + d)::date, image_hash, result, created_at + d
    from payments where shop_id = src.id;

    return next md5(src.id::text || salt)::uuid;
  end loop;
end $$;

revoke execute on function clone_demo_shop(uuid) from public, anon;
grant execute on function clone_demo_shop(uuid) to authenticated, service_role;

-- ── reset_demo + cleanup_expired_demos (P09 Try demo) ──────────────────────────
-- orders/payments/order_lines point at items, customers and messages without cascade, so they go first.
create function delete_shops(ids uuid[]) returns int
  language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from payments where shop_id = any(ids);
  delete from orders where shop_id = any(ids);  -- order_lines cascade
  delete from shops where id = any(ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function delete_shops(uuid[]) from public, anon, authenticated;

-- Reset: drop the caller's demo copies (all rows cascade) and clone fresh ones. Returns the new shop ids.
create function reset_demo(user_id uuid) returns setof uuid
  language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() <> user_id then
    raise exception 'reset_demo: only for yourself';
  end if;
  perform delete_shops(array(select id from shops where is_demo and owner_user_id = user_id));
  return query select clone_demo_shop(user_id);
end $$;

revoke execute on function reset_demo(uuid) from public, anon;
grant execute on function reset_demo(uuid) to authenticated, service_role;

-- Cleanup: delete demo copies past expires_at (templates have no owner and no expiry). Returns how many.
-- Run by the /api/demo/cleanup cron and on every new demo start.
create function cleanup_expired_demos() returns int
  language sql security definer set search_path = public as $$
  select delete_shops(array(select id from shops where is_demo and owner_user_id is not null and expires_at < now()))
$$;

revoke execute on function cleanup_expired_demos() from public, anon, authenticated;
grant execute on function cleanup_expired_demos() to service_role;
