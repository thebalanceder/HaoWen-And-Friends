import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Bubble, Card, CardHead } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { LangToggle } from "@/components/LangToggle";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { StatusChip, toneClass } from "@/components/StatusChip";
import type { PlanResult } from "@/lib/schemas";
import { serverDb } from "@/lib/serverDb";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { AutoRefresh } from "../inbox/AutoRefresh";
import { day, pickup, rm, when } from "../inbox/format";
import { RetryButton } from "../inbox/RetryButton";
import { currentShopId } from "../inbox/shop";
import { DraftReply } from "./DraftReply";
import { PickOrder } from "./PickOrder";
import { loadTonight, planDate, type ApproveItem, type LookItem, type Tonight } from "./tonight";

export const metadata: Metadata = { title: "Tonight · KedaiAgent" };
export const dynamic = "force-dynamic";

const REASONS = new Set([
  "ambiguous_order", "no_open_order", "unknown_item", "not_enough_stock", "low_confidence", "no_items", "no_pickup", "complaint",
  "ungrounded_draft", "target_closed",
]);
const reasonKey = (l: LookItem): StringKey =>
  l.status === "ai_paused" ? "reason.ai_paused" : REASONS.has(l.reason) ? (`reason.${l.reason}` as StringKey) : "reason.unknown";

async function load(shopId: string, date: string): Promise<Tonight | null> {
  try {
    return await loadTonight(serverDb(), shopId, date);
  } catch (e) {
    console.error("tonight: load failed", e);
    return null;
  }
}

export default async function TonightPage({ searchParams }: { searchParams: Promise<{ d?: string | string[] }> }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const now = new Date();
  const d = (await searchParams).d;
  const date = planDate(now, d === "today" || d === "tomorrow" ? d : undefined);
  const data = await load(await currentShopId(), date);
  const isToday = date === planDate(now, "today");

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas">
        <div className="mx-auto flex min-h-14 max-w-120 items-center justify-between gap-3 px-4">
          <h1 className="text-lg font-semibold tracking-tight">{s("tab.tonight")}</h1>
          <LangToggle lang={lang} label={s("word.language")} />
        </div>
      </header>

      <main className="mx-auto grid max-w-120 gap-8 px-4 py-4">
        {data === null ? (
          <Card role="alert" className="border-bad/50">
            <p className="font-semibold">{s("tonight.error")}</p>
            <p className="text-sm text-muted">{s("state.orders_error_hint")}</p>
            <div><RetryButton label={s("action.retry")} /></div>
          </Card>
        ) : (
          <>
            <Section title={s("tonight.approve")} count={data.approve.length}>
              {data.approve.length === 0 ? (
                <Empty>{s("tonight.approve_empty")}</Empty>
              ) : (
                <>
                  {data.approve.map((a) => <ApproveCard key={a.id} item={a} lang={lang} />)}
                  <p className="text-sm text-muted">{s("tonight.approve_hint")}</p>
                </>
              )}
            </Section>

            <Section title={s("tonight.look")} count={data.look.length}>
              {data.look.length === 0 ? (
                <Empty>{s("tonight.look_empty")}</Empty>
              ) : (
                data.look.map((l) => <LookCard key={l.messageId} item={l} lang={lang} time={when(l.sentAt, lang, now)} />)
              )}
            </Section>

            <Section title={`${s("tonight.plan_for")} ${day(data.date, lang)}`}>
              <nav aria-label={s("plan.which_day")} className="grid grid-cols-2 gap-2">
                {([["today", true], ["tomorrow", false]] as const).map(([k, today]) => {
                  const on = isToday === today;
                  return (
                    <Link
                      key={k}
                      href={`/tonight?d=${k}`}
                      aria-current={on ? "true" : undefined}
                      scroll={false}
                      className={`flex min-h-11 items-center justify-center rounded-control border px-3 text-sm font-semibold transition-colors duration-[120ms] ${
                        on ? "border-text bg-raised" : "border-hairline bg-surface text-muted hover:bg-raised"
                      }`}
                    >
                      {s(`plan.${k}`)}
                    </Link>
                  );
                })}
              </nav>
              <Plan plan={data.plan} lang={lang} />
            </Section>
            <AutoRefresh />
          </>
        )}
      </main>
    </>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="flex items-baseline gap-2 text-base font-semibold">
        {title}
        {count ? <span className="rounded-full bg-raised px-2 text-text tabular-nums">{count}</span> : null}
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-card border border-dashed border-hairline px-4 py-3 text-muted">
      <Icon name="check" className="size-4 text-ok" />
      {children}
    </p>
  );
}

function SimChip({ lang }: { lang: Lang }) {
  return (
    <span className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.plain}`}>
      <Icon name="dots" className="size-4" />
      {t(lang, "word.simulator")}
    </span>
  );
}

function ApproveCard({ item, lang }: { item: ApproveItem; lang: Lang }) {
  return (
    <Card>
      <CardHead
        title={item.customer}
        meta={item.question ? <span className="break-words">{t(lang, "tonight.replying_to")} “{item.question}”</span> : undefined}
        aside={item.simulated ? <SimChip lang={lang} /> : <StatusChip kind="message" value="draft" lang={lang} />}
      />
      <DraftReply id={item.id} text={item.text} phone={item.phone} simulated={item.simulated} lang={lang} />
      <ThreadLink customerId={item.customerId} name={item.customer} lang={lang} />
    </Card>
  );
}

function LookCard({ item, lang, time }: { item: LookItem; lang: Lang; time: string }) {
  const pick = item.reason === "ambiguous_order" && item.status === "needs_review" && item.candidates.length > 1;
  return (
    <Card className="border-look/40">
      <CardHead
        title={item.customer}
        meta={<time dateTime={item.sentAt}>{time}</time>}
        aside={item.channel === "simulator" ? <SimChip lang={lang} /> : <StatusChip kind="message" value={item.status} lang={lang} />}
      />
      <Bubble>{item.text ?? t(lang, "inbox.image")}</Bubble>
      <p className="flex items-start gap-2">
        <Icon name="eye" className="mt-0.5 size-4 shrink-0 text-look" />
        <span>{t(lang, reasonKey(item))}</span>
      </p>
      {item.want.length > 0 ? (
        <p className="text-sm text-muted break-words">
          {t(lang, "tonight.asked")} <span className="font-semibold text-text">{item.want.map((w) => `${w.qty} × ${w.item}`).join(", ")}</span>
        </p>
      ) : null}
      {pick ? (
        <PickOrder
          messageId={item.messageId}
          lang={lang}
          choices={item.candidates.map((c) => ({
            id: c.id,
            summary: c.lines.map((l) => `${l.qty} × ${l.item}`).join(", "),
            meta: `${c.pickupAt ? pickup(c.pickupAt, lang) : t(lang, "inbox.no_pickup")} · ${rm(c.total)}`,
          }))}
        />
      ) : null}
      <ThreadLink customerId={item.customerId} name={item.customer} lang={lang} />
    </Card>
  );
}

function ThreadLink({ customerId, name, lang }: { customerId: string; name: string; lang: Lang }) {
  return (
    <Link
      href={`/inbox/${customerId}`}
      aria-label={`${t(lang, "inbox.open_thread")}: ${name}`}
      className="flex min-h-11 items-center gap-1 justify-self-start text-sm font-semibold underline underline-offset-4"
    >
      {t(lang, "inbox.open_thread")}
      <Icon name="arrow" className="size-4" />
    </Link>
  );
}

/** B1's plan, as is: profit first, then what to make / buy / restock. */
function Plan({ plan, lang }: { plan: PlanResult; lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  const buy = plan.shopping.filter((x) => x.need > 0);
  const stock = plan.stock.filter((x) => x.reserved > 0 || x.restock);
  const nothing = plan.make.length === 0 && stock.length === 0 && plan.revenue === 0;
  return (
    <>
      <Card>
        <p className="text-sm tabular-nums text-muted">
          {s("word.revenue")} {rm(plan.revenue)} − {s("word.cost")} {rm(plan.cost)}
        </p>
        <p className="text-4xl leading-tight font-bold tracking-tight tabular-nums">{rm(plan.profit)}</p>
        <p className="text-sm text-muted">{s("word.profit")}</p>
        {plan.no_pickup_order_ids.length > 0 ? (
          <p role="status" className="flex items-start gap-2 border-t border-hairline pt-3 text-sm">
            <Icon name="warn" className="mt-0.5 size-4 shrink-0 text-look" />
            <span><b className="tabular-nums">{plan.no_pickup_order_ids.length}</b> {s("plan.no_pickup")}</span>
          </p>
        ) : null}
      </Card>

      {nothing ? <Empty>{s("plan.empty")}</Empty> : null}

      {plan.make.length > 0 ? (
        <Card>
          <p className="font-semibold">{s("plan.make")}</p>
          <ul className="divide-y divide-hairline">
            {plan.make.map((m) => (
              <li key={m.item_id} className="flex items-baseline gap-3 py-3">
                <b className="min-w-[3ch] text-3xl tabular-nums">{m.qty}</b>
                <span className="min-w-0 break-words">{m.name} <span className="text-muted">{m.unit}</span></span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {plan.make.length > 0 ? (
        <Card>
          <p className="font-semibold">{s("plan.buy")}</p>
          {buy.length === 0 ? (
            <p className="text-muted">{s("plan.buy_empty")}</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {buy.map((b) => (
                <li key={b.ingredient_id} className="flex items-baseline justify-between gap-3 py-3">
                  <span className="min-w-0 break-words">
                    <b className="tabular-nums">{b.need}</b> {b.buy_unit} {b.name}
                  </span>
                  <span className="text-muted tabular-nums">{rm(b.cost)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {stock.length > 0 ? (
        <Card>
          <p className="font-semibold">{s("plan.stock")}</p>
          <ul className="divide-y divide-hairline">
            {stock.map((x) => (
              <li key={x.item_id} className="grid gap-1 py-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 font-semibold break-words">{x.name}</span>
                  {x.restock ? (
                    <span className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.look}`}>
                      <Icon name="warn" className="size-4" />
                      {s("plan.restock")}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm text-muted tabular-nums">
                  <b className="text-text">{x.reserved}</b> {s("plan.reserved")} · <b className="text-text">{x.left}</b> {s("plan.left")}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
