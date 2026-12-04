import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { buttonClass } from "@/components/Button";
import { Card, CardHead } from "@/components/Card";
import { BeforeAfter } from "@/components/ChangeCard";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { PageHeader } from "@/components/PageHeader";
import { StatusChip, toneClass } from "@/components/StatusChip";
import { serverDb } from "@/lib/serverDb";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { AutoRefresh } from "../inbox/AutoRefresh";
import { pickup, rm } from "../inbox/format";
import { RetryButton } from "../inbox/RetryButton";
import { currentShopId } from "../inbox/shop";
import { byPickupDay, dayName, pickupTime, type DayGroup } from "./days";
import { OrderButtons } from "./OrderButtons";
import { loadOrders, type OrderView } from "./orders";
import { UndoButton } from "./UndoButton";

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
  const now = new Date();
  const days = data ? byPickupDay(data.live, now) : [];
  const total = days.reduce((sum, d) => Math.round(sum * 100 + d.total * 100) / 100, 0);

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title={s("tab.orders")}
        subtitle={
          data?.live.length ? (
            <span className="tabular-nums">
              {data.live.length} {s("orders.active")} · {rm(total)}
            </span>
          ) : (
            s("orders.subtitle")
          )
        }
      />

      {data === null ? (
        <EmptyState
          tone="alert"
          icon="warn"
          title={s("state.orders_error")}
          why={s("state.orders_error_hint")}
          actions={[<RetryButton key="retry" label={s("action.retry")} />]}
        />
      ) : (
        <>
          {days.length === 0 ? (
            <EmptyState
              icon="list"
              title={s("orders.empty")}
              why={s("orders.empty_hint")}
              actions={[
                <Link key="inbox" href="/inbox" className={buttonClass("secondary")}>
                  <Icon name="inbox" />
                  {s("orders.open_inbox")}
                </Link>,
              ]}
            />
          ) : (
            // One stack under 1024 px; from 1024, one column per pickup day (wrapping, so sticky headers keep working).
            <div className="grid gap-8 lg:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] lg:items-start lg:gap-6">
              {days.map((d) => (
                <DayColumn key={d.key ?? "none"} day={d} lang={lang} />
              ))}
            </div>
          )}

          {data.closed.length > 0 ? (
            <section aria-labelledby="closed-h" className="grid gap-3">
              <h2 id="closed-h" className="text-xl font-semibold">{s("orders.closed")}</h2>
              <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] lg:gap-6">
                {data.closed.map((o) => (
                  <li key={o.id} className="grid">
                    <ClosedOrder order={o} lang={lang} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <AutoRefresh />
        </>
      )}
    </main>
  );
}

function dayLabel(d: DayGroup, lang: Lang): string {
  if (d.key === null) return t(lang, "inbox.no_pickup");
  if (d.offset === 0) return `${t(lang, "orders.today")} · ${dayName(d.key, lang)}`;
  if (d.offset === 1) return `${t(lang, "orders.tomorrow")} · ${dayName(d.key, lang)}`;
  return dayName(d.key, lang);
}

function DayColumn({ day, lang }: { day: DayGroup; lang: Lang }) {
  const id = `day-${day.key ?? "none"}`;
  const late = day.orders.filter((o) => o.late).length;
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2
        id={id}
        className="sticky top-0 z-10 -mx-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-hairline bg-canvas/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-card lg:border lg:bg-surface lg:px-4"
      >
        <span className="whitespace-nowrap text-xl font-semibold">{dayLabel(day, lang)}</span>
        <span className="rounded-full bg-sunken px-2 font-sans text-sm font-semibold tabular-nums">{day.orders.length}</span>
        {late ? (
          <span className="whitespace-nowrap font-sans text-sm font-semibold text-bad">
            {late} {t(lang, "orders.late").toLowerCase()}
          </span>
        ) : null}
        <span className="ml-auto font-sans text-sm font-semibold tabular-nums text-muted">{rm(day.total)}</span>
      </h2>
      <ul className="grid gap-3">
        {day.orders.map((o) => (
          <li key={o.id} className="grid">
            <LiveOrder order={o} late={o.late} lang={lang} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function LiveOrder({ order, late, lang }: { order: OrderView; late: boolean; lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  return (
    <Card className={late ? "border-bad/45" : order.change ? "border-change/40" : ""}>
      <CardHead
        title={
          <Link href={`/inbox/${order.customerId}`} className="-my-2.5 inline-flex min-h-11 items-center text-lg underline-offset-4 hover:underline">
            {order.customer}
          </Link>
        }
        meta={
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Icon name="clock" className="size-4" />
            {order.pickupAt ? `${s("inbox.pickup")} ${pickupTime(order.pickupAt, lang)}` : s("inbox.no_pickup")}
          </span>
        }
        aside={<span className="shrink-0 text-xl font-bold tabular-nums">{rm(order.total)}</span>}
      />
      {order.change ? (
        <div className="grid gap-2 rounded-control border border-change/30 bg-change/6 px-3 py-2">
          {order.change.map((c) => <BeforeAfter key={c.item} item={c.item} before={c.before} after={c.after} lang={lang} />)}
        </div>
      ) : null}
      <ul className="grid gap-1">
        {order.lines.map((l) => (
          <li key={l.itemId} className="flex gap-2 break-words">
            <b className="min-w-6 text-right tabular-nums">{l.qty}</b>
            <span aria-hidden="true" className="text-muted">×</span>
            <span className="min-w-0">{l.item}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {late ? (
          <span className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.bad}`}>
            <Icon name="warn" className="size-4" />
            {s("orders.late")}
          </span>
        ) : null}
        <StatusChip kind="pay" value={order.payStatus} lang={lang} />
        {order.status === "over_capacity" ? <StatusChip kind="order" value="over_capacity" lang={lang} /> : null}
        {order.changed && !order.change ? (
          <span className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.change}`}>
            <Icon name="swap" className="size-4" />
            {s("orders.changed")}
          </span>
        ) : null}
        <UndoneChip order={order} lang={lang} />
      </div>
      <OrderButtons orderId={order.id} lang={lang} />
      {order.undoId !== null ? <UndoButton activityId={order.undoId} lang={lang} /> : null}
    </Card>
  );
}

// Closed: muted, with its chip. No strike-through, so the names stay readable.
function ClosedOrder({ order, lang }: { order: OrderView; lang: Lang }) {
  return (
    <Card className="bg-canvas text-muted">
      <CardHead
        title={<span className="text-text">{order.customer}</span>}
        meta={order.pickupAt ? `${t(lang, "inbox.pickup")} ${pickup(order.pickupAt, lang)}` : t(lang, "inbox.no_pickup")}
        aside={<StatusChip kind="order" value={order.status} lang={lang} />}
      />
      <p className="flex justify-between gap-3">
        <span className="min-w-0 break-words">{order.lines.map((l) => `${l.qty} × ${l.item}`).join(", ")}</span>
        <span className="tabular-nums">{rm(order.total)}</span>
      </p>
      {order.undone ? <div className="flex"><UndoneChip order={order} lang={lang} /></div> : null}
      {order.undoId !== null ? <UndoButton activityId={order.undoId} lang={lang} /> : null}
    </Card>
  );
}

function UndoneChip({ order, lang }: { order: OrderView; lang: Lang }) {
  if (!order.undone) return null;
  return (
    <span className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.change}`}>
      <Icon name="undo" className="size-4" />
      {t(lang, "orders.undone")}
    </span>
  );
}
