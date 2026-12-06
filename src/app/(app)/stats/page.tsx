import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { buttonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { serverDb } from "@/lib/serverDb";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { day as shortDay, rm } from "../inbox/format";
import { RetryButton } from "../inbox/RetryButton";
import { currentShopId } from "../inbox/shop";
import { planDate } from "../tonight/tonight";
import { Reviews } from "@/components/Reviews";
import { loadReviews } from "@/lib/reviews";
import { loadAnalytics, loadOverview, type Analytics, type Overview } from "./stats";

/** Stats labels live in strings.ts as stats.* keys. */
type CopyKey = { [K in StringKey]: K extends `stats.${infer R}` ? R : never }[StringKey];
const c = (lang: Lang, k: CopyKey) => t(lang, `stats.${k}`);

export const metadata: Metadata = { title: "Stats · KedaiAgent" };
export const dynamic = "force-dynamic";

type View = "overview" | "7" | "30";

async function load<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    console.error("stats: load failed", e);
    return null;
  }
}

const longDay = (date: string, lang: Lang) =>
  new Date(`${date}T12:00:00+08:00`).toLocaleDateString(lang === "ms" ? "ms-MY" : "en-MY", {
    timeZone: "Asia/Kuala_Lumpur", weekday: "long", day: "numeric", month: "long",
  });

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ v?: string | string[] }> }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: CopyKey) => c(lang, k);
  const v = (await searchParams).v;
  const view: View = v === "7" || v === "30" ? v : "overview";
  const today = planDate(new Date(), "today");
  const shopId = await currentShopId();
  const data = view === "overview"
    ? await load(() => loadOverview(serverDb(), shopId, today))
    : await load(() => loadAnalytics(serverDb(), shopId, today, Number(view)));
  const reviews = await load(() => loadReviews(serverDb(), shopId));

  return (
    <main className="mx-auto max-w-7xl px-4 pt-6 pb-10 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader
        title={s("title")}
        subtitle={view === "overview" ? `${s("today_for")} ${longDay(today, lang)}` : `${view} ${s("last_days")}`}
        actions={<ViewSwitch view={view} lang={lang} />}
      />
      {data === null ? (
        <EmptyState
          tone="alert"
          icon="warn"
          title={s("error")}
          why={s("error_why")}
          actions={[<RetryButton key="retry" label={s("retry")} />]}
        />
      ) : view === "overview" ? (
        <OverviewView o={data as Overview} lang={lang} />
      ) : (
        <AnalyticsView a={data as Analytics} lang={lang} />
      )}
      {reviews ? <div className="mt-10"><Reviews r={reviews} lang={lang} /></div> : null}
      <p className="mt-8 text-sm text-muted">{s("simulator_note")}</p>
    </main>
  );
}

function ViewSwitch({ view, lang }: { view: View; lang: Lang }) {
  const opts: [View, CopyKey][] = [["overview", "overview"], ["7", "days7"], ["30", "days30"]];
  return (
    <nav aria-label={c(lang, "which_view")} className="inline-grid grid-cols-3 gap-1 rounded-full bg-sunken p-1">
      {opts.map(([k, label]) => (
        <Link
          key={k}
          href={k === "overview" ? "/stats" : `/stats?v=${k}`}
          aria-current={view === k ? "true" : undefined}
          scroll={false}
          className={`flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-[120ms] ${
            view === k ? "bg-surface text-text shadow-raised" : "text-muted hover:text-text"
          }`}
        >
          {c(lang, label)}
          {k === "overview" ? null : <span className="sr-only"> ({c(lang, "analytics")})</span>}
        </Link>
      ))}
    </nav>
  );
}

const pct = (n: number) => `${Math.round(n)}%`;

function OverviewView({ o, lang }: { o: Overview; lang: Lang }) {
  const s = (k: CopyKey) => c(lang, k);
  const { labelled, relabelled, fixed_orders } = o.accuracy;
  const right = labelled ? Math.max(0, labelled - relabelled - fixed_orders) / labelled * 100 : null;
  return (
    <div className="grid gap-10">
      <section className="grid gap-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="col-span-2 grid">
            <StatCard hero label={s("revenue")} value={rm(o.revenue)} comparison={s("placed_today")} />
          </div>
          <StatCard label={s("orders")} value={o.orders} comparison={s("placed_today")} />
          <StatCard label={s("pickups")} value={o.pickups} comparison={s("orders_unit")} />
          <StatCard label={s("look")} value={o.look} />
          <StatCard label={s("drafts")} value={o.drafts} />
          <StatCard label={s("unpaid")} value={o.unpaid} comparison={`${rm(o.unpaid_rm)}${o.held_rm > 0 ? ` + ${rm(o.held_rm)} ${t(lang, "word.not_confirmed")}` : ""}`} />
          <StatCard label={s("low_stock")} value={o.low_stock} comparison={s("items_unit")} />
        </div>
        {o.orders === 0 ? <p className="text-sm text-muted">{s("no_orders_today")}</p> : null}
      </section>
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold">{s("ai")}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={s("ai_messages")} value={o.ai.messages}
            comparison={o.ai.paused ? `${o.ai.paused} ${s("ai_paused")}` : undefined} />
          <StatCard label={s("ai_speed")} value={o.ai.messages ? `${o.ai.avg_s.toFixed(1)} s` : "–"} />
          <StatCard label={s("ai_cost")} value={o.ai.messages ? `RM${o.ai.rm_per_message.toFixed(3)}` : "–"} />
          <StatCard label={s("ai_right")} value={right === null ? "–" : pct(right)} comparison={s("ai_right_note")} />
        </div>
      </section>
    </div>
  );
}

function AnalyticsView({ a, lang }: { a: Analytics; lang: Lang }) {
  const s = (k: CopyKey) => c(lang, k);
  if (a.orders === 0 && Object.keys(a.labels).length === 0)
    return (
      <EmptyState icon="list" title={s("empty_title")} why={s("empty_why")}
        actions={[<Link key="inbox" href="/inbox" className={buttonClass("primary")}>{s("to_inbox")}</Link>]} />
    );
  const labelKeys = ["order", "change", "cancel", "payment", "question", "complaint", "other"] as const;
  return (
    <div className="grid gap-10">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={s("revenue")} value={rm(a.revenue)} />
        <StatCard label={s("orders")} value={a.orders} />
        <StatCard label={s("avg")} value={rm(a.avg)} />
        <StatCard label={s("profit")} value={rm(a.profit)} comparison={s("profit_note")} />
      </div>
      <PerDay a={a} lang={lang} />
      <div className="grid gap-4 md:grid-cols-2">
        <Bars title={s("top")} lang={lang} rows={a.top.map((r) => ({ label: r.name, n: r.qty }))} />
        <Bars title={s("labels")} lang={lang} rows={[
          ...labelKeys.map((k) => ({ label: t(lang, `label.${k}`), n: a.labels[k] ?? 0 })),
          ...(a.labels.none ? [{ label: s("none"), n: a.labels.none }] : []),
        ].filter((r) => r.n > 0).sort((x, y) => y.n - x.n)} />
        <Bars title={s("payments")} lang={lang} keepZeros
          rows={(["matched", "mismatch", "duplicate", "unmatched"] as const).map((k) => ({ label: s(k), n: a.payments[k] }))} />
        <Bars title={s("status")} lang={lang} keepZeros
          rows={(["open", "done", "cancelled"] as const).map((k) => ({ label: s(k), n: a.status[k] }))} />
      </div>
    </div>
  );
}

/** Revenue per day: one hue, bars from a shared baseline, 2 px gap, native tooltip per bar, a table for screen readers. */
function PerDay({ a, lang }: { a: Analytics; lang: Lang }) {
  const max = Math.max(...a.perDay.map((d) => d.revenue), 1);
  const ends = [a.perDay[0]!, a.perDay.at(-1)!];
  return (
    <Card className="grid gap-3 p-4 sm:p-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-semibold">{c(lang, "per_day")}</h2>
        <p className="text-sm text-muted tabular-nums">{c(lang, "highest")} {rm(Math.max(...a.perDay.map((d) => d.revenue)))}</p>
      </div>
      <div aria-hidden className="flex h-40 items-end gap-[2px] border-b border-hairline-2">
        {a.perDay.map((d) => (
          <div key={d.day} title={`${shortDay(d.day, lang)}: ${rm(d.revenue)}`}
            className="group flex h-full min-w-0 flex-1 items-end">
            <div className="mx-auto w-full max-w-12 rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-80"
              style={{ height: d.revenue > 0 ? `max(${(d.revenue / max) * 100}%, 2px)` : 0 }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="flex justify-between text-sm text-muted">
        <span>{shortDay(ends[0].day, lang)}</span>
        <span>{shortDay(ends[1].day, lang)}</span>
      </div>
      <table className="sr-only">
        <caption>{c(lang, "per_day")}</caption>
        <thead><tr><th>{c(lang, "day")}</th><th>{c(lang, "revenue")}</th></tr></thead>
        <tbody>{a.perDay.map((d) => <tr key={d.day}><td>{shortDay(d.day, lang)}</td><td>{rm(d.revenue)}</td></tr>)}</tbody>
      </table>
    </Card>
  );
}

/** A labelled horizontal bar per row; the number is always written next to the bar. */
function Bars({ title, rows, lang, keepZeros = false }: {
  title: string; rows: { label: string; n: number }[]; lang: Lang; keepZeros?: boolean;
}) {
  const shown = keepZeros ? rows : rows.filter((r) => r.n > 0);
  const max = Math.max(...shown.map((r) => r.n), 1);
  return (
    <Card className="grid content-start gap-3 p-4 sm:p-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">{c(lang, "nothing_yet")}</p>
      ) : (
        <ul className="grid gap-2">
          {shown.map((r) => (
            <li key={r.label} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
              <span className="truncate">{r.label}</span>
              <span className="h-3 rounded-r-[4px] bg-primary" style={{ width: r.n > 0 ? `${(r.n / max) * 100}%` : 0 }} />
              <span className="font-semibold tabular-nums">{r.n}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
