# KedaiAgent — Database Schema (v4.0, Jom Bina)

**Updated:** 1 Dec 2026 · Supabase Postgres. Logic in [02-TRD](02-TRD.md).

Every table except `shops` has `shop_id`. Row-level security limits each signed-in seller to rows of her own `shop_id`. Money is `numeric(10,2)` in RM. Times are `timestamptz`, shown in Malaysia time.

## 1. Tables

```sql
create table shops (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,                       -- null for demo shops
  name text not null,
  business_type text not null check (business_type in ('made_to_order','sell_from_stock')),
  is_demo boolean not null default false,
  language text not null default 'ms',      -- ms | en (UI labels)
  tone_examples text[] not null default '{}',
  unanswered_hours int not null default 3,
  lead_time_days int not null default 1,
  telegram_enabled boolean not null default false,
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
  active boolean not null default true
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
  channel text not null check (channel in ('telegram','simulator','import')),
  channel_ref text,                         -- telegram chat.id, or the name in a chat export
  created_at timestamptz not null default now(),
  unique (shop_id, channel, channel_ref)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  channel text not null check (channel in ('telegram','simulator','import')),
  text text,
  image_path text,                          -- Supabase Storage path (slips, photos)
  sent_at timestamptz not null,             -- time on the customer's side
  label text check (label in ('order','change','cancel','payment','question','complaint','other')),
  label_by text check (label_by in ('ai','seller')),
  ai_json jsonb,                            -- raw validated AI output
  status text not null default 'new'
    check (status in ('new','processed','needs_review','queued','draft','sent','discarded','failed')),
  reply_to uuid references messages(id),    -- outgoing reply → the message it answers
  created_at timestamptz not null default now()
);
create index on messages (shop_id, customer_id, sent_at desc);

create table orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  customer_id uuid not null references customers(id),
  pickup_at timestamptz,
  payment_method text check (payment_method in ('cod','transfer')),
  status text not null default 'open'
    check (status in ('open','over_capacity','done','cancelled')),
  pay_status text not null default 'unpaid' check (pay_status in ('unpaid','paid','check')),
  source_message_id uuid references messages(id),
  changed boolean not null default false,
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

create table setup_sessions (               -- F17; nothing else is written until Save
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id),        -- set on Save
  transcript jsonb not null default '[]',
  draft jsonb not null default '{}',
  saved_at timestamptz
);
```

## 2. Rules enforced by the database

- `activity_log` is insert-only: revoke `update` and `delete` from the app role.
- An `undoes` row can't target a row that is already undone (a unique index on `undoes`).
- `order_lines.unit_price` is copied at order time, so later price edits don't change old orders.
- `payments.image_hash` + `shop_id` lookups find duplicate slips.
- Messages with `channel = 'simulator'` are excluded from every "real use" number (a `real_messages` view filters them out).

## 3. Seed data (demo shops, invented)

**Kuih Kak Ani (demo)**, made to order, lead time 1 day:

| Item | Unit | Price | Capacity/day | Recipe per unit |
|---|---|---|---|---|
| Seri muka | kotak (8 pcs) | RM 12 | 60 | rice flour 0.15 kg, santan 0.25 tin, pandan 0.1 ikat, eggs 1 |
| Kuih lapis | kotak (10 pcs) | RM 10 | 40 | rice flour 0.12 kg, santan 0.2 tin, sugar 0.1 kg |
| Karipap | 10 pcs | RM 8 | 80 | flour 0.2 kg, potato 0.3 kg, oil 0.05 L |

Ingredients with costs (e.g. santan RM 3.20/tin, rice flour RM 4.50/kg) and a small pantry.
Customers: Aina (regular, COD), Ben (transfer, changes his mind), Chloe (asks questions), Dina (unpaid order from yesterday).
Seed messages: one order, one change ("tukar jadi 3"), one cancel, one slip with the right amount, one duplicate slip, one unanswered question 5 hours old.

**Bundle Ayu (demo)**, sell from stock: 6 preloved items (kemeja, tudung, seluar) with `stock_qty` 1–5, buy-in prices and `low_stock_at` 1. Three customers, one reservation, one cancel.
