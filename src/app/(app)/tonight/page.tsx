import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { buttonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Icon, type IconName } from "@/components/Icon";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { StatusChip, toneClass } from "@/components/StatusChip";
import type { Tone } from "@/components/status";
import type { PlanResult } from "@/lib/schemas";
import { serverDb } from "@/lib/serverDb";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { AutoRefresh } from "../inbox/AutoRefresh";
import { CreditBanner } from "../inbox/CreditBanner";
import { pickup, rm, when } from "../inbox/format";
import { creditOut } from "../inbox/inbox";
import { RetryButton } from "../inbox/RetryButton";
import { currentShopId } from "../inbox/shop";
import { DraftReply } from "./DraftReply";
import { PickOrder } from "./PickOrder";
import { Profit } from "./Profit";
import { reasonKey } from "./reasons";
import { loadTonight, planDate, type ApproveItem, type LookItem, type Tonight } from "./tonight";

export const metadata: Metadata = { title: "Tonight · KedaiAgent" };
export const dynamic = "force-dynamic";

async function load(shopId: string, date: string): Promise<(Tonight & { noCredit: boolean }) | null> {
  try {
    const db = serverDb();
    const [tonight, noCredit] = await Promise.all([loadTonight(db, shopId, date), creditOut(db, shopId)]);
    return { ...tonight, noCredit };
  } catch (e) {
    console.error("tonight: load failed", e);
    return null;
  }
}

/** "Sabtu, 5 Disember": the one day this page is about, shown under the title next to its Today / Tomorrow switch. */
const longDay = (date: string, lang: Lang) =>
  new Date(`${date}T12:00:00+08:00`).toLocaleDateString(lang === "ms" ? "ms-MY" : "en-MY", {
    timeZone: "Asia/Kuala_Lumpur", weekday: "long", day: "numeric", month: "long",
  });

export default async function TonightPage({ searchParams }: { searchParams: Promise<{ d?: string | string[] }> }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const now = new Date();
  const d = (await searchParams).d;
  const date = planDate(now, d === "today" || d === "tomorrow" ? d : undefined);
  const data = await load(await currentShopId(), date);
  const isToday = date === planDate(now, "today");

  const paste = (variant: "primary" | "secondary") => (
    <Link key={variant} href="/inbox" className={buttonClass(variant)}>
      <Icon name="copy" className="size-4" />
      {s("u3.paste")}
    </Link>
  );

  return (
    <main className="mx-auto max-w-7xl px-4 pt-6 pb-10 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader
        title={s("tab.tonight")}
        subtitle={`${s("tonight.plan_for")} ${longDay(date, lang)}`}
        actions={
          <>
            <DaySwitch isToday={isToday} lang={lang} />
            <span className="hidden sm:contents">{paste("secondary")}</span>
          </>
        }
      />

      {data === null ? (
        <EmptyState
          tone="alert"
          icon="warn"
          title={s("tonight.error")}
          why={s("state.orders_error_hint")}
          actions={[<RetryButton key="retry" label={s("action.retry")} />]}
        />
      ) : (
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-8">
          <div className="grid min-w-0 gap-10">
            {data.noCredit ? <CreditBanner lang={lang} /> : null}
            {isEmptyDay(data.plan) ? (
              <EmptyState icon="moon" title={s("u3.empty_title")} why={s("u3.empty_why")} actions={[paste("primary")]} />
            ) : (
              <Summary plan={data.plan} lang={lang} isToday={isToday} />
            )}

            {data.approve.length > 0 ? (
              <Section title={s("tonight.approve")} count={data.approve.length} aside={s("u3.never_sent")}>
                {data.approve.map((a) => <ApproveCard key={a.id} item={a} lang={lang} />)}
              </Section>
            ) : null}

            {data.look.length > 0 ? (
              <Section title={s("tonight.look")} count={data.look.length} tone="alert">
                {data.look.map((l) => <LookCard key={l.messageId} item={l} lang={lang} time={when(l.sentAt, lang, now)} />)}
              </Section>
            ) : null}
          </div>

          {isEmptyDay(data.plan) ? null : (
            <aside className="min-w-0 lg:sticky lg:top-6">
              <Work plan={data.plan} lang={lang} />
            </aside>
          )}
          <AutoRefresh />
        </div>
      )}
    </main>
  );
}

const isEmptyDay = (plan: PlanResult) => plan.revenue === 0 && plan.make.length === 0;

function DaySwitch({ isToday, lang }: { isToday: boolean; lang: Lang }) {
  return (
    <nav aria-label={t(lang, "plan.which_day")} className="inline-grid grid-cols-2 gap-1 rounded-full bg-sunken p-1">
      {([["today", true], ["tomorrow", false]] as const).map(([k, today]) => {
        const on = isToday === today;
        return (
          <Link
            key={k}
            href={`/tonight?d=${k}`}
            aria-current={on ? "true" : undefined}
            scroll={false}
            className={`flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors duration-[120ms] ${
              on ? "bg-surface text-text shadow-raised" : "text-muted hover:text-text"
            }`}
          >
            {t(lang, `plan.${k}`)}
          </Link>
        );
      })}
    </nav>
  );
}

function Section({ title, count, aside, tone = "plain", children }: {
  title: string; count: number; aside?: string; tone?: "plain" | "alert"; children: React.ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          {title}
          <span
            className={`grid min-w-6 place-items-center rounded-full px-1.5 font-sans text-sm font-bold tabular-nums ${
              tone === "alert" ? "bg-alert text-on-primary" : "bg-sunken text-text"
            }`}
          >
            {count}
          </span>
        </h2>
        {aside ? <p className="text-sm text-muted">{aside}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** "+RM12.00" / "−RM3.00": this plan's profit against the same day last week. */
const vsWeek = (now: number, before: number) => {
  const d = Math.round((now - before) * 100) / 100;
  return `${d < 0 ? "−" : "+"}${rm(Math.abs(d))}`;
};

/** The profit hero (dark, pandan glow) and the three figures it is made of. */
function Summary({ plan, lang, isToday }: { plan: PlanResult; lang: Lang; isToday: boolean }) {
  const s = (k: StringKey) => t(lang, k);
  const label = s(isToday ? "u3.profit_today" : "u3.profit_tomorrow");
  const costPct = plan.revenue > 0 ? Math.round((plan.cost / plan.revenue) * 100) : 0;
  const profitPct = 100 - costPct;
  const small = (v: string) => <span className="font-sans text-base font-bold sm:text-xl">{v}</span>;
  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(11rem,14rem)]">
      <section aria-label={label} className="theme-dark glow-pandan grid content-between gap-8 rounded-card p-6 sm:p-8">
        <div className="grid gap-2">
          <p className="text-sm font-medium text-muted">{label}</p>
          <Profit value={plan.profit} />
          <p className="text-sm text-muted tabular-nums">
            {plan.previous_profit == null ? s("u3.vs_none") : `${vsWeek(plan.profit, plan.previous_profit)} ${s("u3.vs_last_week")}`}
          </p>
        </div>
        <div className="grid gap-2">
          <div aria-hidden className="flex h-2 gap-1">
            <span className="rounded-full bg-hairline-2" style={{ flexGrow: Math.max(costPct, 1) }} />
            <span className="rounded-full bg-primary" style={{ flexGrow: Math.max(profitPct, 0) }} />
          </div>
          <p className="flex flex-wrap justify-between gap-x-4 text-sm text-muted tabular-nums">
            <span>{s("word.cost")} <b className="text-text">{costPct}%</b></span>
            <span>{s("word.profit")} <b className="text-text">{profitPct}%</b> {s("u3.of_revenue")}</span>
          </p>
          {plan.no_pickup_order_ids.length > 0 ? (
            <p role="status" className="mt-2 flex items-start gap-2 border-t border-hairline pt-3 text-sm">
              <Icon name="warn" className="mt-0.5 size-4 shrink-0 text-look" />
              <span><b className="tabular-nums">{plan.no_pickup_order_ids.length}</b> {s("plan.no_pickup")}</span>
            </p>
          ) : null}
          {plan.pending_review > 0 ? (
            <p role="status" className="mt-2 flex items-start gap-2 border-t border-hairline pt-3 text-sm">
              <Icon name="eye" className="mt-0.5 size-4 shrink-0 text-look" />
              <span><b className="tabular-nums">{plan.pending_review}</b> {s(plan.pending_review === 1 ? "plan.pending_review_one" : "plan.pending_review")}</span>
            </p>
          ) : null}
          {plan.over_capacity > 0 ? (
            <p role="status" className="mt-2 flex items-start gap-2 border-t border-hairline pt-3 text-sm">
              <Icon name="warn" className="mt-0.5 size-4 shrink-0 text-look" />
              <span><b className="tabular-nums">{plan.over_capacity}</b> {s(plan.over_capacity === 1 ? "plan.over_capacity_one" : "plan.over_capacity")}</span>
            </p>
          ) : null}
        </div>
      </section>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-1 sm:gap-3">
        <StatCard label={s("word.revenue")} value={small(rm(plan.revenue))} />
        <StatCard label={s("word.cost")} value={small(rm(plan.cost))} comparison={`${costPct}% ${s("u3.revenue_share")}`} />
        <StatCard label={s("tab.orders")} value={small(String(plan.order_count))}
          comparison={plan.order_count ? `${plan.unpaid_count} ${s("pay.unpaid").toLowerCase()}` : s("u3.no_data")} />
      </div>
    </div>
  );
}

function SimChip({ lang }: { lang: Lang }) {
  return (
    <span className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.plain}`}>
      <Icon name="dots" className="size-4" />
      {t(lang, "word.simulator")}
    </span>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-raised font-semibold text-wait">
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

function ApproveCard({ item, lang }: { item: ApproveItem; lang: Lang }) {
  const head = (
    <>
      <div className="flex items-center gap-3">
        <Avatar name={item.customer} />
        <ThreadLink customerId={item.customerId} name={item.customer} lang={lang} />
        <span className="ml-auto">
          {item.simulated ? <SimChip lang={lang} /> : <StatusChip kind="message" value="draft" lang={lang} />}
        </span>
      </div>
      {item.question ? (
        <blockquote className="max-w-[92%] rounded-card rounded-tl-sm bg-raised px-4 py-3 break-words">
          <span className="sr-only">{t(lang, "tonight.replying_to")} </span>
          {item.question}
        </blockquote>
      ) : null}
    </>
  );
  return <DraftReply id={item.id} text={item.text} phone={item.phone} simulated={item.simulated} telegram={item.telegram} lang={lang} head={head} />;
}

function LookCard({ item, lang, time }: { item: LookItem; lang: Lang; time: string }) {
  const s = (k: StringKey) => t(lang, k);
  const cancelAsk = item.reason === "cancel_request" && item.status === "needs_review" && item.candidates.length > 0;
  const pick = cancelAsk || (item.reason === "ambiguous_order" && item.status === "needs_review" && item.candidates.length > 1);
  const paused = item.status === "ai_paused";
  return (
    <article
      className={`grid min-w-0 gap-3 rounded-card border p-4 ${
        paused ? "border-look/30 bg-look/5" : "border-alert/25 bg-linear-to-b from-alert-soft to-surface to-60%"
      }`}
    >
      <div className="flex items-start gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-control text-on-primary ${paused ? "bg-look" : "bg-alert"}`}>
          <Icon name={paused ? "pause" : "warn"} className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{item.customer}</p>
          <p className="text-text-2">{s(reasonKey(item.status, item.reason))}</p>
        </div>
        {item.channel === "simulator" ? (
          <SimChip lang={lang} />
        ) : (
          <time dateTime={item.sentAt} className="shrink-0 text-sm text-muted">{time}</time>
        )}
      </div>
      <blockquote className="max-w-[92%] rounded-control border border-hairline bg-surface px-4 py-3 break-words">
        {item.text ?? s("inbox.image")}
      </blockquote>
      {item.want.length > 0 ? (
        <p className="text-sm text-muted break-words">
          {s("tonight.asked")} <span className="font-semibold text-text">{item.want.map((w) => `${w.qty} × ${w.item}`).join(", ")}</span>
        </p>
      ) : null}
      {pick ? (
        <PickOrder
          messageId={item.messageId}
          lang={lang}
          {...(cancelAsk ? { legend: "tonight.cancel_legend", button: "tonight.accept_cancel" } as const : {})}
          choices={item.candidates.map((c) => ({
            id: c.id,
            summary: c.lines.map((l) => `${l.qty} × ${l.item}`).join(", "),
            meta: `${c.pickupAt ? pickup(c.pickupAt, lang) : s("inbox.no_pickup")} · ${rm(c.total)}`,
          }))}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/inbox/${item.customerId}`} className={buttonClass("secondary")} aria-label={`${s("u3.reply_self")}: ${item.customer}`}>
          <Icon name="inbox" className="size-4" />
          {s("u3.reply_self")}
        </Link>
        {item.reason === "unknown_item" ? (
          <Link href="/shop" className={buttonClass("quiet")}>{s("u3.add_to_menu")}</Link>
        ) : null}
      </div>
    </article>
  );
}

function ThreadLink({ customerId, name, lang }: { customerId: string; name: string; lang: Lang }) {
  return (
    <Link
      href={`/inbox/${customerId}`}
      aria-label={`${t(lang, "inbox.open_thread")}: ${name}`}
      className="min-w-0 font-semibold break-words underline-offset-4 hover:underline"
    >
      {name}
    </Link>
  );
}

/** Tonight's batch: what to make, stock against it, and the shopping list folded away. */
function Work({ plan, lang }: { plan: PlanResult; lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  const stock = new Map(plan.stock.map((x) => [x.item_id, x]));
  const buy = plan.shopping.filter((x) => x.need > 0);
  const restockOnly = plan.stock.filter((x) => x.restock && !plan.make.some((m) => m.item_id === x.item_id));
  const chip = (tone: Tone, icon: IconName, text: string) => (
    <span className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 text-sm font-semibold ${toneClass[tone]}`}>
      <Icon name={icon} className="size-4" />
      {text}
    </span>
  );

  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-semibold">{s("u3.work")}</h2>
      <Card className="gap-0 p-0 shadow-raised">
        {plan.make.length === 0 ? (
          <p className="px-4 py-4 text-muted">{s("plan.empty")}</p>
        ) : (
          <ul className="divide-y divide-hairline px-4">
            {plan.make.map((m) => {
              const st = stock.get(m.item_id);
              return (
                <li key={m.item_id} className="flex items-center gap-3 py-4">
                  <div className="grid min-w-0 flex-1 justify-items-start gap-1.5">
                    <p className="font-semibold break-words">{m.name}</p>
                    {st
                      ? st.restock
                        ? chip("look", "warn", `${s("plan.restock")} · ${st.left} ${s("plan.left")}`)
                        : chip("ok", "check", s("u3.stock_ok"))
                      : null}
                  </div>
                  <p className="grid shrink-0 justify-items-end leading-none">
                    <b className="font-display text-3xl font-semibold tabular-nums">{m.qty}</b>
                    <span className="mt-1 text-sm text-muted">{m.unit}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        {restockOnly.length > 0 ? (
          <p className="flex items-start gap-2 border-t border-hairline px-4 py-3 text-sm">
            <Icon name="warn" className="mt-0.5 size-4 shrink-0 text-look" />
            <span><b>{s("plan.restock")}:</b> {restockOnly.map((x) => x.name).join(", ")}</span>
          </p>
        ) : null}

        {plan.make.length > 0 && buy.length === 0 ? (
          <p className="border-t border-hairline px-4 py-4 text-sm text-muted">{s("plan.buy_empty")}</p>
        ) : null}
        {buy.length > 0 ? (
          <details className="border-t border-hairline">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
              <span className="text-sm text-muted">
                <b className="text-text tabular-nums">{buy.length}</b> {s("u3.to_buy")}
              </span>
              <span className={`${buttonClass("secondary")} pointer-events-none`}>
                <Icon name="list" className="size-4" />
                {s("u3.shopping_list")}
              </span>
            </summary>
            <ul className="divide-y divide-hairline border-t border-hairline px-4">
              {buy.map((b) => (
                <li key={b.ingredient_id} className="flex items-baseline justify-between gap-3 py-3">
                  <span className="min-w-0 break-words">
                    <b className="tabular-nums">{b.need}</b> {b.buy_unit} {b.name}
                  </span>
                  <span className="text-muted tabular-nums">{rm(b.cost)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Card>
    </section>
  );
}
