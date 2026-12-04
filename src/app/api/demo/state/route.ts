// GET ?shop=<id>: everything the Try demo page shows for one shop (RLS: only the visitor's own rows).
import { NextResponse } from "next/server";
import { tomorrowMY } from "@/lib/demo";
import { dayPlan } from "@/lib/plan";
import { fail, myShops, ownShop } from "../own";

export async function GET(req: Request) {
  const own = await ownShop(new URL(req.url).searchParams.get("shop"));
  if (!own) return fail(404, "Not your demo shop");
  const { db, shop } = own;
  const date = tomorrowMY(new Date());
  const [shops, plan, inbox, phone, counted] = await Promise.all([
    myShops(db),
    dayPlan(db, shop.id, date),
    db.from("messages").select("id, direction, channel, text, label, status, sent_at, ai_json, customers(display_name)")
      .eq("shop_id", shop.id).eq("direction", "in").order("sent_at", { ascending: false }).limit(30),
    db.from("messages").select("id, direction, channel, text, status, sent_at")
      .eq("shop_id", shop.id).in("channel", ["simulator", "telegram"]).order("sent_at").limit(50),
    db.from("real_messages").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).eq("direction", "in"),
  ]);
  return NextResponse.json({ shop, shops, date, plan, inbox: inbox.data ?? [], phone: phone.data ?? [], messageCount: counted.count ?? 0 });
}
