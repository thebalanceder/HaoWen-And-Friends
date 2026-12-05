-- Order tracker: a kitchen stage for live orders, a random token for the public /track page, and the customer's
-- email (from the Google Form CSV) for status notices. Run once on the live Supabase (SQL editor).
-- stage only matters while status is open/over_capacity; done (collected) and cancelled stay in orders.status.
alter table orders add column if not exists stage text not null default 'received'
  check (stage in ('received','preparing','ready'));
alter table orders add column if not exists track_token uuid not null default gen_random_uuid() unique;
alter table customers add column if not exists email text;
-- the customer's own link: /track/<this> lists their orders at this shop, no password
alter table customers add column if not exists track_token uuid not null default gen_random_uuid() unique;
