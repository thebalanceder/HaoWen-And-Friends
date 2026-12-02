// Status is never colour alone: every value gets an icon, a word and a tone (design brief §1).
import type { Label, MessageStatus, Order } from "@/lib/schemas";
import type { StringKey } from "@/lib/strings";
import type { IconName } from "./Icon";

export type Tone = "ok" | "look" | "bad" | "wait" | "change" | "plain";
export type StatusMeta = { icon: IconName; word: StringKey; tone: Tone };

type Kinds = {
  order: Order["status"];
  pay: Order["pay_status"];
  message: MessageStatus;
  label: Label;
};
export type StatusKind = keyof Kinds;

const meta: { [K in StatusKind]: Record<Kinds[K], StatusMeta> } = {
  order: {
    open: { icon: "list", word: "order.open", tone: "plain" },
    over_capacity: { icon: "warn", word: "order.over_capacity", tone: "look" },
    done: { icon: "check", word: "order.done", tone: "ok" },
    cancelled: { icon: "x", word: "order.cancelled", tone: "plain" },
  },
  pay: {
    unpaid: { icon: "money", word: "pay.unpaid", tone: "plain" },
    paid: { icon: "check", word: "pay.paid", tone: "ok" },
    check: { icon: "eye", word: "pay.check", tone: "look" },
  },
  message: {
    new: { icon: "inbox", word: "message.new", tone: "plain" },
    processed: { icon: "check", word: "message.processed", tone: "ok" },
    needs_review: { icon: "eye", word: "message.needs_review", tone: "look" },
    ai_paused: { icon: "pause", word: "message.ai_paused", tone: "look" },
    queued: { icon: "clock", word: "message.queued", tone: "plain" },
    draft: { icon: "hand", word: "message.draft", tone: "wait" },
    sent: { icon: "check", word: "message.sent", tone: "ok" },
    discarded: { icon: "x", word: "message.discarded", tone: "plain" },
    failed: { icon: "warn", word: "message.failed", tone: "bad" },
  },
  label: {
    order: { icon: "cart", word: "label.order", tone: "plain" },
    change: { icon: "swap", word: "label.change", tone: "change" },
    cancel: { icon: "x", word: "label.cancel", tone: "plain" },
    payment: { icon: "money", word: "label.payment", tone: "plain" },
    question: { icon: "question", word: "label.question", tone: "plain" },
    complaint: { icon: "frown", word: "label.complaint", tone: "bad" },
    other: { icon: "dots", word: "label.other", tone: "plain" },
  },
};

export function statusMeta<K extends StatusKind>(kind: K, value: Kinds[K]): StatusMeta {
  return meta[kind][value];
}
