import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Card, CardHead } from "@/components/Card";
import { BeforeAfter } from "@/components/ChangeCard";
import { Icon } from "@/components/Icon";
import { LangToggle } from "@/components/LangToggle";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { StatusChip, toneClass } from "@/components/StatusChip";
import { serverDb } from "@/lib/serverDb";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { AutoRefresh } from "../inbox/AutoRefresh";
import { pickup, rm } from "../inbox/format";
import { RetryButton } from "../inbox/RetryButton";
import { currentShopId } from "../inbox/shop";
import { OrderButtons } from "./OrderButtons";
import { loadOrders, type OrderView } from "./orders";

export const metadata: Metadata = { title: "Orders · KedaiAgent" };
export const dynamic = "force-dynamic";

async function load(shopId: string) {
  try {
    return await loadOrders(serverDb(), shopId);
  } catch (e) {
    console.error("orders: load failed", e);
    return null;
  }
}

export default async function OrdersPage() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const data = await load(await currentShopId());

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas">
        <div className="mx-auto flex min-h-14 max-w-120 items-center justify-between gap-3 px-4">
          <h1 className="text-lg font-semibold tracking-tight">{s("tab.orders")}</h1>
          <LangToggle lang={lang} label={s("word.language")} />
        </div>
      </header>

      <main className="mx-auto grid max-w-120 gap-8 px-4 py-4">
        {data === null ? (
          <Card role="alert" className="border-bad/50">
            <p className="font-semibold">{s("state.orders_error")}</p>
            <p className="text-sm text-muted">{s("state.orders_error_hint")}</p>
            <div><RetryButton label={s("action.retry")} /></div>
          </Card>
        ) : (
          <>
            <section className="grid gap-3">
              <h2 className="flex items-baseline gap-2 text-base font-semibold">
                {s("orders.live")}
                {data.live.length ? <span className="rounded-full bg-raised px-2 text-text tabular-nums">{data.live.length}</span> : null}
              </h2>
              {data.live.length === 0 ? (
                <p className="rounded-card border border-dashed border-hairline px-4 py-3 text-muted">{s("inbox.no_orders")}</p>
              ) : (
                data.live.map((o) => <LiveOrder key={o.id} order={o} lang={lang} />)
              )}
            </section>

            {data.closed.length > 0 ? (
              <section className="grid gap-3">
                <h2 className="text-base font-semibold">{s("orders.closed")}</h2>
                {data.closed.map((o) => <ClosedOrder key={o.id} order={o} lang={lang} />)}
              </section>
            ) : null}
            <AutoRefresh />
          </>
        )}
      </main>
    </>
  );
}

function When({ order, lang }: { order: OrderView; lang: Lang }) {
  return <>{order.pickupAt ? `${t(lang, "inbox.pickup")} ${pickup(order.pickupAt, lang)}` : t(lang, "inbox.no_pickup")}</>;
}

function LiveOrder({ order, lang }: { order: OrderView; lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  return (
    <Card className={order.change ? "border-change/40" : ""}>
      <CardHead
        title={
          <Link href={`/inbox/${order.customerId}`} className="underline-offset-4 hover:underline">
            {order.customer}
          </Link>
        }
        meta={<When order={order} lang={lang} />}
        aside={<span className="shrink-0 text-lg font-bold tabular-nums">{rm(order.total)}</span>}
      />
      {order.change ? (
        <div className="grid gap-2 rounded-control border border-change/30 bg-change/6 px-3 py-2">
          {order.change.map((c) => <BeforeAfter key={c.item} item={c.item} before={c.before} after={c.after} lang={lang} />)}
        </div>
      ) : null}
      <ul className="grid gap-1">
        {order.lines.map((l) => (
          <li key={l.itemId} className="break-words">
            <b className="tabular-nums">{l.qty}</b> × {l.item}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <StatusChip kind="pay" value={order.payStatus} lang={lang} />
        {order.status === "over_capacity" ? <StatusChip kind="order" value="over_capacity" lang={lang} /> : null}
        {order.changed && !order.change ? (
          <span className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.change}`}>
            <Icon name="swap" className="size-4" />
            {s("orders.changed")}
          </span>
        ) : null}
      </div>
      <OrderButtons orderId={order.id} lang={lang} />
    </Card>
  );
}

function ClosedOrder({ order, lang }: { order: OrderView; lang: Lang }) {
  const cancelled = order.status === "cancelled";
  return (
    <Card className="opacity-80">
      <CardHead
        title={<span className={cancelled ? "text-muted line-through" : ""}>{order.customer}</span>}
        meta={<When order={order} lang={lang} />}
        aside={<StatusChip kind="order" value={order.status} lang={lang} />}
      />
      <p className={`flex justify-between gap-3 ${cancelled ? "text-muted line-through" : ""}`}>
        <span className="min-w-0 break-words">{order.lines.map((l) => `${l.item} × ${l.qty}`).join(", ")}</span>
        <span className="tabular-nums">{rm(order.total)}</span>
      </p>
    </Card>
  );
}
