import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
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
import { pickupText } from "@/lib/replies";
import { emailReady, noticeText, pickupPlace, STAGES, type Stage, type Track } from "@/lib/tracker";
import { AutoRefresh } from "../inbox/AutoRefresh";
import { pickup, rm } from "../inbox/format";
import { RetryButton } from "../inbox/RetryButton";
import { currentShopId } from "../inbox/shop";
import { byPickupDay, dayName, pickupTime, type DayGroup } from "./days";
import { Notify } from "./Notify";
import { OrderButtons } from "./OrderButtons";
import { UndoButton } from "./UndoButton";
import { loadOrders, splitTotal, type OrderView } from "./orders";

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

/** What every card needs to offer a status notice. */
type Ctx = { lang: Lang; shop: string; origin: string; emailOn: boolean; place: string | null };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const data = await load(await currentShopId());
  const h = await headers();
  const ctx: Ctx = {
    lang, shop: data?.shop ?? "", emailOn: emailReady(), place: pickupPlace(data?.facts ?? []),
    origin: `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`,
  };
  const want = (await searchParams).stage;
  const stage = STAGES.find((x) => x === want) ?? null;
  const now = new Date();
  const counts = Object.fromEntries(STAGES.map((x) => [x, data?.live.filter((o) => o.track === x).length ?? 0])) as Record<Stage, number>;
  const days = data ? byPickupDay(stage ? data.live.filter((o) => o.track === stage) : data.live, now) : [];
  const total = splitTotal(days.flatMap((d) => d.orders));

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title={s("tab.orders")}
        subtitle={
          data?.live.length ? (
            <span className="tabular-nums">
              {data.live.length} {s("orders.active")} · {rm(total.counted)}
              {total.held > 0 ? ` + ${rm(total.held)} ${s("word.not_confirmed")}` : null}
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
          {data.live.length ? <StageFilter stage={stage} counts={counts} total={data.live.length} lang={lang} /> : null}
          {days.length === 0 && stage ? (
            <p className="text-muted">{s("track.none")}</p>
          ) : days.length === 0 ? (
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
                <DayColumn key={d.key ?? "none"} day={d} ctx={ctx} />
              ))}
            </div>
          )}

          {data.closed.length > 0 ? (
            <section aria-labelledby="closed-h" className="grid gap-3">
              <h2 id="closed-h" className="text-xl font-semibold">{s("orders.closed")}</h2>
              <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] lg:gap-6">
                {data.closed.map((o) => (
                  <li key={o.id} className="grid">
                    <ClosedOrder order={o} ctx={ctx} />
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

function StageFilter({ stage, counts, total, lang }: { stage: Stage | null; counts: Record<Stage, number>; total: number; lang: Lang }) {
  const chip = (href: string, label: string, n: number, on: boolean) => (
    <Link key={href} href={href} aria-current={on ? "page" : undefined} scroll={false}
      className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-semibold ${on ? "border-text bg-text text-canvas" : "border-hairline bg-surface"}`}>
      {label}
      <span className="tabular-nums opacity-75">{n}</span>
    </Link>
  );
  return (
    <nav aria-label={t(lang, "track.filter")} className="flex flex-wrap gap-2">
      {chip("/orders", t(lang, "track.all"), total, stage === null)}
      {STAGES.map((x) => chip(`/orders?stage=${x}`, t(lang, `track.${x}`), counts[x], stage === x))}
    </nav>
  );
}

const TRACK_TONE: Record<Track, string> = {
  received: toneClass.plain, preparing: toneClass.wait, ready: toneClass.ok, collected: toneClass.ok, cancelled: toneClass.plain,
};
function TrackChip({ track, lang }: { track: Track; lang: Lang }) {
  return (
    <span className={`inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-full border px-3 pl-2 text-sm font-semibold ${TRACK_TONE[track]}`}>
      <Icon name={track === "cancelled" ? "x" : track === "received" ? "inbox" : track === "preparing" ? "clock" : "check"} className="size-4" />
      {t(lang, `track.${track}`)}
    </span>
  );
}

function OrderNotify({ order, ctx }: { order: OrderView; ctx: Ctx }) {
  const url = `${ctx.origin}/track/${order.trackToken}`;
  const ready = { // the collect reminder: what, how much, paid or not, where and when (DB values)
    items: order.lines.map((l) => `${l.qty} × ${l.item}`).join(", "), total: order.total, paid: order.payStatus === "paid",
    place: ctx.place, pickup: order.pickupAt ? pickupText(order.pickupAt, order.lang) : null,
  };
  return (
    <Notify
      key={`${order.id}-${order.track}`} // a new step starts a fresh message
      orderId={order.id} channel={order.notice} phone={order.phone} emailReady={ctx.emailOn} lang={ctx.lang}
      link={url} // the same link the notice carries: one per order (#207)
      text={noticeText({ customer: order.customer, shop: ctx.shop, track: order.track, url, ready }, order.lang)} // the customer's language
    />
  );
}

function DayColumn({ day, ctx }: { day: DayGroup; ctx: Ctx }) {
  const { lang } = ctx;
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
            <LiveOrder order={o} late={o.late} ctx={ctx} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function LiveOrder({ order, late, ctx }: { order: OrderView; late: boolean; ctx: Ctx }) {
  const { lang } = ctx;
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
            {order.pickupAt ? `${s("inbox.pickup")} ${pickupTime(order.pickupAt, lang) ?? s("orders.no_pickup_time")}` : s("inbox.no_pickup")}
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
        <TrackChip track={order.track} lang={lang} />
        <StatusChip kind="pay" value={order.payStatus} lang={lang} />
        {order.status === "over_capacity" ? <StatusChip kind="order" value="over_capacity" lang={lang} /> : null}
        {order.changed && !order.change ? (
          <span className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.change}`}>
            <Icon name="swap" className="size-4" />
            {s("orders.changed")}
          </span>
        ) : null}
      </div>
      <OrderButtons orderId={order.id} track={order.track} lang={lang} />
      <OrderNotify order={order} ctx={ctx} />
      {order.undo ? <UndoButton key={order.undo.id} target={order.undo} lang={lang} /> : null}
    </Card>
  );
}

// Closed: muted, with its chip. No strike-through, so the names stay readable.
function ClosedOrder({ order, ctx }: { order: OrderView; ctx: Ctx }) {
  const { lang } = ctx;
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
      <OrderNotify order={order} ctx={ctx} />
      {order.undo ? <UndoButton key={order.undo.id} target={order.undo} lang={lang} /> : null}
    </Card>
  );
}
