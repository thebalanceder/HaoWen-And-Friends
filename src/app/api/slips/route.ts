// POST /api/slips — read a transfer slip image and match it to one of the seller's orders (P14).
// The matcher only returns matched | mismatch | duplicate | unmatched; an unreadable slip goes back for a look.
import { NextResponse } from "next/server";
import { z } from "zod";
import { formatApiError } from "@/lib/demo";
import { AiInvalid, AiPaused } from "@/lib/ilmu";
import { draftSlipReply, matchPayment, readSlip, slipHash } from "@/lib/payments";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../demo/own";

const Body = z.object({
  shopId: z.string().uuid(),
  image: z.string().min(1), // data URL or Supabase Storage path
  customerId: z.string().uuid().optional(),
  messageId: z.string().uuid().optional(),
  amount: z.number().nonnegative().optional(), // seller typed it in: skip the vision call
  reference: z.string().nullable().optional(),
  paidOn: z.string().date().nullable().optional(),
});

export const maxDuration = 60;

const UNREADABLE = "Couldn't read this slip. Type the amount in by hand, or try a clearer photo.";

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Need shopId and a slip image");
  const own = await ownShop(parsed.data.shopId, false);
  if (!own) return fail(404, "Not your shop");
  const body = parsed.data;
  const shopId = own.shop.id;
  const db = serverDb();

  let customerId = body.customerId ?? null;
  if (!customerId && body.messageId)
    customerId = (await db.query<{ customer_id: string }>(
      `select customer_id from messages where id = $1 and shop_id = $2`, [body.messageId, shopId])).rows[0]?.customer_id ?? null;
  if (!customerId) return fail(400, "Need customerId or messageId");

  let amount = body.amount ?? null;
  let reference = body.reference ?? null;
  let paidOn = body.paidOn ?? null;
  if (body.amount === undefined) {
    try {
      const slip = await readSlip(body.image);
      if (!slip.clear || slip.amount === null)
        return NextResponse.json({ result: "needs_review", reason: "unreadable_slip", error: UNREADABLE }, { status: 422 });
      amount = slip.amount;
      reference = slip.reference;
      paidOn = slip.paid_on;
    } catch (e) {
      if (e instanceof AiInvalid)
        return NextResponse.json({ result: "needs_review", reason: "invalid_ai_output", error: UNREADABLE }, { status: 422 });
      if (!(e instanceof AiPaused)) throw e;
      // 402 out of credit, 503 rate limit / timeout: the client tells them apart without parsing reason
      const status = e.reason === "no_credit" ? 402 : 503;
      return NextResponse.json(
        { result: "ai_paused", reason: e.reason, error: formatApiError(status, { code: e.reason }) },
        { status },
      );
    }
  }

  const match = await matchPayment(db, {
    shopId, customerId, messageId: body.messageId ?? null,
    amount, reference, paidOn, imageHash: slipHash(body.image),
  });
  // a Telegram customer gets the result as a draft reply; Approve sends it through the bot
  const tg = (await db.query(`select 1 from customers where id = $1 and shop_id = $2 and channel = 'telegram'`, [customerId, shopId])).rows.length;
  const drafted = tg ? await draftSlipReply(db, shopId, customerId, match, body.messageId ?? null) : null;
  return NextResponse.json({ ...match, drafted });
}
