// POST {shopId, kind}: a sample transfer slip for the demo, run through the real matcher (matchPayment).
// No image and no AI read: the demo picks the amount, so a visitor can see matched / different amount / already used.
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { matchPayment } from "@/lib/payments";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../own";

const Body = z.object({ shopId: z.string(), kind: z.enum(["matched", "mismatch", "duplicate"]) });

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, "Choose a demo shop and a slip");
  const own = await ownShop(body.data.shopId);
  if (!own) return fail(404, "Not your demo shop");
  const shopId = own.shop.id;
  const db = serverDb(); // ownShop checked the shop is the visitor's demo copy

  if (body.data.kind === "duplicate") {
    // "already used": send the shop's last slip again, same image hash
    const last = (await db.query<{ customer_id: string; amount: string | null; image_hash: string; name: string }>(`
      select p.customer_id, p.amount, p.image_hash, c.display_name as name from payments p join customers c on c.id = p.customer_id
      where p.shop_id = $1 and p.image_hash is not null order by p.created_at desc limit 1`, [shopId])).rows[0];
    if (!last) return fail(409, "Send a slip first, then send the same one again.");
    const match = await matchPayment(db, { shopId, customerId: last.customer_id, amount: last.amount === null ? null : Number(last.amount), imageHash: last.image_hash });
    return NextResponse.json({ ...match, customer: last.name });
  }

  // the newest order still waiting for money
  const order = (await db.query<{ customer_id: string; total: string; name: string }>(`
    select o.customer_id, c.display_name as name, coalesce(sum(l.qty * l.unit_price), 0) as total
    from orders o join customers c on c.id = o.customer_id left join order_lines l on l.order_id = o.id
    where o.shop_id = $1 and o.status <> 'cancelled' and o.pay_status <> 'paid'
    group by o.id, c.display_name order by o.created_at desc limit 1`, [shopId])).rows[0];
  if (!order) return fail(409, "Every order is paid. Tap Start over for fresh orders.");
  const total = Number(order.total);
  const amount = body.data.kind === "matched" ? total : total > 5 ? total - 5 : total + 5;
  const match = await matchPayment(db, { shopId, customerId: order.customer_id, amount, imageHash: `demo-slip-${randomUUID()}` });
  return NextResponse.json({ ...match, customer: order.name });
}
