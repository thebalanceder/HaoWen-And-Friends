// Which label a "Needs a look" message gets. An AI pause names its cause (#123): out of credit reads differently
// from a busy or slow AI. An order stopped by the shop status (#148) says full or closed.
import type { StringKey } from "@/lib/strings";

const REVIEW = new Set([
  "ambiguous_order", "no_open_order", "unknown_item", "not_enough_stock", "low_confidence", "no_items", "no_pickup", "complaint",
  "ungrounded_draft", "target_closed", "shop_full", "shop_closed", "cancel_request",
]);
const PAUSE = new Set(["no_credit", "rate_limit", "timeout"]);

export function reasonKey(status: "needs_review" | "ai_paused", reason: string): StringKey {
  if (status === "ai_paused") return PAUSE.has(reason) ? (`reason.${reason}` as StringKey) : "reason.ai_paused";
  return REVIEW.has(reason) ? (`reason.${reason}` as StringKey) : "reason.unknown";
}
