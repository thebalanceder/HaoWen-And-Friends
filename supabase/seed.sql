-- KedaiAgent demo seed (P03). Invented data. Run after schema.sql, as the service role / postgres.
-- Two demo template shops (is_demo, no owner): clone them per user with clone_demo_shop(user_id).
-- Times are relative to now(): "tomorrow" pickups, a 5-hour-old unanswered question.
-- Hand-worked plan + profit for these rows: tests/fixtures/seed-expected.json (P07a tests against it).
--
-- Id scheme: <kind>0000000-0000-4000-8000-0000000000NN
--   a shops · b items · c ingredients · d customers · e messages · f orders · 9 payments
--   NN 01-49 = Kuih Kak Ani, 51-99 = Bundle Ayu
-- DEMO_SHOP_IDS=a0000000-0000-4000-8000-000000000001,a0000000-0000-4000-8000-000000000051

begin;

-- ── Shops ──────────────────────────────────────────────────────────────────────
insert into shops (id, owner_user_id, name, business_type, is_demo, language, tone_examples, facts, unanswered_hours, lead_time_days) values
  ('a0000000-0000-4000-8000-000000000001', null, 'Kuih Kak Ani', 'made_to_order', true, 'ms',
   array['Baik kak, dah catat ye 😊', 'Terima kasih! Nanti akak siapkan pagi esok.'],
   array['Pickup: depan rumah, Taman Melati (dekat LRT)', 'Halal, home kitchen', 'Bayar COD atau transfer Maybank', 'Order sehari awal'], 3, 1),
  ('a0000000-0000-4000-8000-000000000051', null, 'Bundle Ayu', 'sell_from_stock', true, 'ms',
   array['Ok sis, Ayu simpan untuk awak ya 💕', 'Thank you sis!'],
   array['Pos atau COD area Shah Alam', 'Transfer Maybank sahaja', 'Barang preloved, no return'], 3, 1);

-- ── Kuih Kak Ani: items (unit_cost = recipe cost, see fixture) ─────────────────
insert into items (id, shop_id, name, aliases, unit, price, unit_cost, daily_capacity) values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Seri muka',
   array['sm','seri muka','kuih seri muka','serimuka'], 'kotak', 12.00, 2.15, 60),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Kuih lapis',
   array['lapis','kuih lapis','kueh lapis'], 'kotak', 10.00, 1.50, 40),
  ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'Karipap',
   array['karipap','curry puff','kari pap'], '10 pcs', 8.00, 2.20, 80);

insert into ingredients (id, shop_id, name, buy_unit, cost_per_buy_unit, in_pantry) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Tepung beras', 'kg',    4.50, 1),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Santan',       'tin',   3.20, 1),
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'Pandan',       'ikat',  1.75, 0),
  ('c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'Telur',        'biji',  0.50, 3),
  ('c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'Gula',         'kg',    3.20, 1),
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'Tepung gandum','kg',    3.00, 0.5),
  ('c0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'Kentang',      'kg',    4.00, 0),
  ('c0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000001', 'Minyak',       'L',     8.00, 1);

insert into recipe_lines (item_id, ingredient_id, qty_per_unit) values
  -- seri muka: 0.15 kg tepung beras, 0.25 tin santan, 0.1 ikat pandan, 1 telur
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 0.15),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 0.25),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 0.1),
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000004', 1),
  -- kuih lapis: 0.12 kg tepung beras, 0.2 tin santan, 0.1 kg gula
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 0.12),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 0.2),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000005', 0.1),
  -- karipap: 0.2 kg tepung gandum, 0.3 kg kentang, 0.05 L minyak
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000006', 0.2),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000007', 0.3),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000008', 0.05);

insert into customers (id, shop_id, display_name, channel, phone, channel_ref) values
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Aina',  'paste', '60123456701', 'Aina'),
  ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Ben',   'paste', '60123456702', 'Ben'),
  ('d0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'Chloe', 'paste', '60123456703', 'Chloe'),
  ('d0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'Dina',  'paste', '60123456704', 'Dina');

-- ── Kuih Kak Ani: messages (17) ────────────────────────────────────────────────
insert into messages (id, shop_id, customer_id, direction, channel, text, image_path, sent_at, label, label_by, ai_json, status, reply_to) values
  -- Dina: order yesterday, slip today (right amount), then the same slip again (duplicate)
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004', 'in', 'paste',
   'kak nak lapis 2 kotak n karipap 1 utk lusa ye, nanti sy transfer', null, now() - interval '26 hours', 'order', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004', 'out', 'paste',
   'Baik Dina, kuih lapis 2 kotak + karipap 1, jumlah RM28. Terima kasih 😊', null, now() - interval '25 hours', null, null, null, 'sent', 'e0000000-0000-4000-8000-000000000001'),
  ('e0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004', 'in', 'screenshot',
   null, 'demo/slip-dina-28.jpg', now() - interval '3 hours', 'payment', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004', 'in', 'screenshot',
   null, 'demo/slip-dina-28.jpg', now() - interval '2 hours', 'payment', 'ai', null, 'processed', null),
  -- Aina: order seri muka (COD), then a karipap order she cancels
  ('e0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'in', 'paste',
   'kak nak 2 kotak seri muka esok ambik pagi, cod ye', null, now() - interval '6 hours', 'order', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'out', 'paste',
   'Baik Aina, seri muka 2 kotak esok pagi, COD RM24 ye 😊', null, now() - interval '5 hours 50 minutes', null, null, null, 'sent', 'e0000000-0000-4000-8000-000000000005'),
  ('e0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'in', 'paste',
   'oh lupa, tambah karipap 2 jugak boleh', null, now() - interval '5 hours 40 minutes', 'order', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'in', 'paste',
   'sorry kak cancel karipap tu, adik dah beli', null, now() - interval '4 hours', 'cancel', 'ai', null, 'processed', null),
  -- Ben: order 2, changes to 3, pays the old amount (wrong-amount slip)
  ('e0000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', 'in', 'paste',
   'boss nak sm 2 kotak utk esok, i transfer', null, now() - interval '7 hours', 'order', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', 'in', 'paste',
   'eh tukar jadi 3 ye', null, now() - interval '6 hours 30 minutes', 'change', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', 'out', 'paste',
   'Ok Ben, dah tukar jadi seri muka 3 kotak, RM36 ye', null, now() - interval '6 hours 20 minutes', null, null, null, 'sent', 'e0000000-0000-4000-8000-000000000010'),
  ('e0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', 'in', 'screenshot',
   'dah transfer', 'demo/slip-ben-24.jpg', now() - interval '1 hour', 'payment', 'ai', null, 'processed', null),
  -- Chloe: a question answered, an unknown item (needs a look), a question 5 hours old with no reply
  ('e0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000003', 'in', 'paste',
   'berapa harga karipap?', null, now() - interval '9 hours', 'question', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000014', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000003', 'out', 'paste',
   'Karipap RM8 untuk 10 biji ye 😊', null, now() - interval '8 hours 50 minutes', null, null, null, 'sent', 'e0000000-0000-4000-8000-000000000013'),
  ('e0000000-0000-4000-8000-000000000015', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000003', 'in', 'paste',
   'nak 2 kuih bahulu', null, now() - interval '8 hours', 'order', 'ai',
   '{"reason":"unknown_item","unknown":["kuih bahulu"]}', 'needs_review', null),
  ('e0000000-0000-4000-8000-000000000016', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000003', 'in', 'paste',
   'kak hari raya nanti buka order tak? nak tempah banyak utk open house', null, now() - interval '5 hours', 'question', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000017', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'in', 'paste',
   'ok kak tq 🙏', null, now() - interval '3 hours 50 minutes', 'other', 'ai', null, 'processed', null);

-- Pickups: tomorrow 10:00 Malaysia time (inside lead_time_days = 1).
insert into orders (id, shop_id, customer_id, pickup_at, payment_method, status, pay_status, source_message_id, changed) values
  ('f0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004',
   (((now() at time zone 'Asia/Kuala_Lumpur')::date + 1) + time '10:00') at time zone 'Asia/Kuala_Lumpur', 'transfer', 'open', 'paid',   'e0000000-0000-4000-8000-000000000001', false),
  ('f0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001',
   (((now() at time zone 'Asia/Kuala_Lumpur')::date + 1) + time '10:00') at time zone 'Asia/Kuala_Lumpur', 'cod',      'open', 'unpaid', 'e0000000-0000-4000-8000-000000000005', false),
  ('f0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001',
   (((now() at time zone 'Asia/Kuala_Lumpur')::date + 1) + time '10:00') at time zone 'Asia/Kuala_Lumpur', 'cod',      'cancelled', 'unpaid', 'e0000000-0000-4000-8000-000000000007', false),
  ('f0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002',
   (((now() at time zone 'Asia/Kuala_Lumpur')::date + 1) + time '10:00') at time zone 'Asia/Kuala_Lumpur', 'transfer', 'open', 'check',  'e0000000-0000-4000-8000-000000000009', true);

insert into order_lines (order_id, item_id, qty, unit_price) values
  ('f0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 2, 10.00),  -- Dina lapis ×2
  ('f0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000003', 1,  8.00),  -- Dina karipap ×1
  ('f0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 2, 12.00),  -- Aina seri muka ×2
  ('f0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000003', 2,  8.00),  -- Aina karipap ×2 (cancelled)
  ('f0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', 3, 12.00);  -- Ben seri muka 2→3

insert into payments (id, shop_id, customer_id, order_id, message_id, amount, reference, paid_on, image_hash, result) values
  ('90000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004',
   'f0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 28.00, 'MBB20261201A', current_date, 'demo-hash-dina-28', 'matched'),
  ('90000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004',
   'f0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 28.00, 'MBB20261201A', current_date, 'demo-hash-dina-28', 'duplicate'),
  ('90000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002',
   'f0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000012', 24.00, 'CIMB88812', current_date, 'demo-hash-ben-24', 'mismatch');

-- ── Bundle Ayu: items (stock_qty = left after open reservations) ──────────────
insert into items (id, shop_id, name, aliases, unit, price, unit_cost, stock_qty, low_stock_at) values
  ('b0000000-0000-4000-8000-000000000051', 'a0000000-0000-4000-8000-000000000051', 'Kemeja biru (M)',
   array['kemeja biru','kemeja m biru','blouse biru'], 'helai', 25.00, 10.00, 1, 1),
  ('b0000000-0000-4000-8000-000000000052', 'a0000000-0000-4000-8000-000000000051', 'Kemeja putih (L)',
   array['kemeja putih','kemeja l putih'], 'helai', 25.00, 10.00, 3, 1),
  ('b0000000-0000-4000-8000-000000000053', 'a0000000-0000-4000-8000-000000000051', 'Tudung bawal krim',
   array['bawal krim','tudung krim','bawal'], 'helai', 15.00, 5.00, 1, 1),
  ('b0000000-0000-4000-8000-000000000054', 'a0000000-0000-4000-8000-000000000051', 'Tudung sarung hitam',
   array['sarung hitam','tudung hitam','tudung sarung'], 'helai', 18.00, 6.00, 4, 1),
  ('b0000000-0000-4000-8000-000000000055', 'a0000000-0000-4000-8000-000000000051', 'Seluar slack kelabu',
   array['slack','seluar slack','slack kelabu'], 'helai', 30.00, 12.00, 2, 1),
  ('b0000000-0000-4000-8000-000000000056', 'a0000000-0000-4000-8000-000000000051', 'Seluar jeans',
   array['jeans','seluar jeans'], 'helai', 35.00, 15.00, 5, 1);

insert into customers (id, shop_id, display_name, channel, phone, channel_ref) values
  ('d0000000-0000-4000-8000-000000000051', 'a0000000-0000-4000-8000-000000000051', 'Farah', 'paste', '60123456751', 'Farah'),
  ('d0000000-0000-4000-8000-000000000052', 'a0000000-0000-4000-8000-000000000051', 'Gina',  'paste', '60123456752', 'Gina'),
  ('d0000000-0000-4000-8000-000000000053', 'a0000000-0000-4000-8000-000000000051', 'Hana',  'paste', '60123456753', 'Hana');

-- ── Bundle Ayu: messages (8) ───────────────────────────────────────────────────
insert into messages (id, shop_id, customer_id, direction, channel, text, image_path, sent_at, label, label_by, ai_json, status, reply_to) values
  ('e0000000-0000-4000-8000-000000000051', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000051', 'in', 'paste',
   'sis nak kemeja size M warna biru, esok cod boleh?', null, now() - interval '5 hours 30 minutes', 'order', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000052', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000051', 'out', 'paste',
   'Ok sis, Ayu simpan kemeja biru M untuk awak ya, RM25 COD esok 💕', null, now() - interval '5 hours 20 minutes', null, null, null, 'sent', 'e0000000-0000-4000-8000-000000000051'),
  ('e0000000-0000-4000-8000-000000000053', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000052', 'in', 'paste',
   'kak nak tudung sarung hitam 1 n seluar slack 1, cod kat stesen LRT esok', null, now() - interval '4 hours 30 minutes', 'order', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000054', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000052', 'out', 'paste',
   'Boleh sis! Tudung sarung hitam + slack kelabu, RM48 COD LRT esok ya', null, now() - interval '4 hours 20 minutes', null, null, null, 'sent', 'e0000000-0000-4000-8000-000000000053'),
  ('e0000000-0000-4000-8000-000000000055', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000053', 'in', 'paste',
   'sis tudung bawal krim tu still ada? nak 1', null, now() - interval '3 hours', 'order', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000056', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000053', 'in', 'paste',
   'eh sorry sis cancel yang tadi, dah jumpa kat kedai', null, now() - interval '2 hours 30 minutes', 'cancel', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000057', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000053', 'in', 'paste',
   'ada seluar jeans size 30 tak?', null, now() - interval '1 hour', 'question', 'ai', null, 'processed', null),
  ('e0000000-0000-4000-8000-000000000058', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000051', 'in', 'paste',
   'tq sis 🥰', null, now() - interval '30 minutes', 'other', 'ai', null, 'processed', null);

insert into orders (id, shop_id, customer_id, pickup_at, payment_method, status, pay_status, source_message_id, changed) values
  ('f0000000-0000-4000-8000-000000000051', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000051',
   (((now() at time zone 'Asia/Kuala_Lumpur')::date + 1) + time '18:00') at time zone 'Asia/Kuala_Lumpur', 'cod', 'open',      'unpaid', 'e0000000-0000-4000-8000-000000000051', false),
  ('f0000000-0000-4000-8000-000000000052', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000052',
   (((now() at time zone 'Asia/Kuala_Lumpur')::date + 1) + time '18:00') at time zone 'Asia/Kuala_Lumpur', 'cod', 'open',      'unpaid', 'e0000000-0000-4000-8000-000000000053', false),
  ('f0000000-0000-4000-8000-000000000053', 'a0000000-0000-4000-8000-000000000051', 'd0000000-0000-4000-8000-000000000053',
   (((now() at time zone 'Asia/Kuala_Lumpur')::date + 1) + time '18:00') at time zone 'Asia/Kuala_Lumpur', 'cod', 'cancelled', 'unpaid', 'e0000000-0000-4000-8000-000000000055', false);

insert into order_lines (order_id, item_id, qty, unit_price) values
  ('f0000000-0000-4000-8000-000000000051', 'b0000000-0000-4000-8000-000000000051', 1, 25.00),  -- Farah kemeja biru
  ('f0000000-0000-4000-8000-000000000052', 'b0000000-0000-4000-8000-000000000054', 1, 18.00),  -- Gina tudung sarung
  ('f0000000-0000-4000-8000-000000000052', 'b0000000-0000-4000-8000-000000000055', 1, 30.00),  -- Gina slack
  ('f0000000-0000-4000-8000-000000000053', 'b0000000-0000-4000-8000-000000000053', 1, 15.00);  -- Hana bawal (cancelled, stock released)

commit;
