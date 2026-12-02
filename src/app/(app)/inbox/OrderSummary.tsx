import { StatusChip } from "@/components/StatusChip";
import { t, type Lang } from "@/lib/strings";
import { pickup, rm } from "./format";
import type { OrderBrief } from "./inbox";

/** One open order, read-only: items × qty, pickup, total from DB prices, pay status. Changes go through B1 code (#32). */
export function OrderSummary({ order, lang }: { order: OrderBrief; lang: Lang }) {
  return (
    <div className="grid gap-1">
      <p className="font-semibold break-words">
        {order.lines.map((l) => `${l.qty} × ${l.item}`).join(", ")}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
        <span>{order.pickupAt ? `${t(lang, "inbox.pickup")} ${pickup(order.pickupAt, lang)}` : t(lang, "inbox.no_pickup")}</span>
        <span className="font-semibold text-text tabular-nums">{rm(order.total)}</span>
        <StatusChip kind="pay" value={order.payStatus} lang={lang} />
        {order.status === "over_capacity" ? <StatusChip kind="order" value="over_capacity" lang={lang} /> : null}
      </div>
    </div>
  );
}
