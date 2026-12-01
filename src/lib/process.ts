import changeFx from "../../tests/fixtures/ilmu/change.json";
import newOrderFx from "../../tests/fixtures/ilmu/new-order.json";
import questionFx from "../../tests/fixtures/ilmu/question.json";
import { AiResult, NormalizedMessage, type ProcessResult } from "./schemas";

// shortcut: P00 stub picks a recorded fixture by keyword; P04 replaces it with the real ILMU call + rules.
export async function processMessage(shopId: string, msg: NormalizedMessage): Promise<ProcessResult> {
  void shopId;
  const text = NormalizedMessage.parse(msg).text?.toLowerCase() ?? "";
  const fx = /tukar|change/.test(text) ? changeFx : text.includes("?") ? questionFx : newOrderFx;
  return {
    message_id: null,
    status: "processed",
    ai: AiResult.parse(fx.ai),
    order_id: null,
    review_reason: null,
    candidate_order_ids: [],
  };
}
