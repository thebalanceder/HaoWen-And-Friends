-- B1 (6 Dec user test): orders flagged over_capacity before #209 were never re-checked, so a 1-box order could stay
-- "full" with a "sorry, full" draft. Re-check every waiting order once, with the same rule as src/lib/capacity.ts
-- (applyCapacity + recheckShop): in pickup order, an order fits when, for each capped item, the day's total of
-- not-cancelled, not-waiting orders plus this order is within daily_capacity. One that fits is reopened and its waiting
-- "sorry, full" draft becomes the normal confirmation (REOPENED_REPLY; the app adds the DB order summary under it).
-- Run once on the live Supabase (SQL editor). Safe to run again: it only reopens orders that fit.
do $$
declare w record;
begin
  for w in select id, customer_id, source_message_id from orders where status = 'over_capacity' order by pickup_at, created_at loop
    if not exists (
      select 1 from orders o
      join order_lines l on l.order_id = o.id
      join items i on i.id = l.item_id and i.daily_capacity is not null
      join order_lines l2 on l2.item_id = i.id
      join orders o2 on o2.id = l2.order_id
        and (o2.status not in ('cancelled', 'over_capacity') or o2.id = o.id)
        and (o2.pickup_at at time zone 'Asia/Kuala_Lumpur')::date = (o.pickup_at at time zone 'Asia/Kuala_Lumpur')::date
      where o.id = w.id and o.pickup_at is not null
      group by i.id, i.daily_capacity having sum(l2.qty) > i.daily_capacity
    ) then
      update orders set status = 'open' where id = w.id;
      update messages d set text = 'Baik kak, dah catat ye 😊 / Noted, thank you!'
      from messages m
      where d.reply_to = m.id and d.direction = 'out' and d.status = 'draft' and d.text like 'Maaf, % dah penuh.%'
        and m.customer_id = w.customer_id
        and (m.id = w.source_message_id
          or (m.label = 'change' and not exists (select 1 from orders x where x.customer_id = w.customer_id and x.status = 'over_capacity')));
    end if;
  end loop;
end $$;
