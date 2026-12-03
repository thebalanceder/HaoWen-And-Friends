import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Card } from "@/components/Card";
import { Icon, type IconName } from "@/components/Icon";
import { LangToggle } from "@/components/LangToggle";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { StatusChip, toneClass } from "@/components/StatusChip";
import { serverDb } from "@/lib/serverDb";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { AutoRefresh } from "./AutoRefresh";
import { when } from "./format";
import { CreditBanner } from "./CreditBanner";
import { creditOut, customerNames, FILTERS, loadInboxView, toFilter, type CustomerRow, type Filter, type InboxView } from "./inbox";
import { OrderSummary } from "./OrderSummary";
import { PasteBox } from "./PasteBox";
import { RetryButton } from "./RetryButton";
import { currentShopId } from "./shop";

export const metadata: Metadata = { title: "Inbox · KedaiAgent" };
export const dynamic = "force-dynamic";

const CHIP: Record<Filter, { icon: IconName; word: StringKey; tone: string }> = {
  orders: { icon: "cart", word: "filter.orders", tone: "text-text" },
  look: { icon: "eye", word: "filter.look", tone: "text-look" },
  questions: { icon: "question", word: "filter.questions", tone: "text-look" },
  payments: { icon: "money", word: "filter.payments", tone: "text-text" },
};

async function load(shopId: string, filter?: Filter): Promise<{ view: InboxView; names: string[]; noCredit: boolean } | null> {
  try {
    const db = serverDb();
    const [view, names, noCredit] = await Promise.all([loadInboxView(db, shopId, filter), customerNames(db, shopId), creditOut(db, shopId)]);
    return { view, names, noCredit };
  } catch (e) {
    console.error("inbox: load failed", e);
    return null;
  }
}

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ f?: string | string[] }> }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const filter = toFilter((await searchParams).f);
  const data = await load(await currentShopId(), filter);
  const now = new Date();

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas">
        <div className="mx-auto flex min-h-14 max-w-120 items-center justify-between gap-3 px-4">
          <h1 className="text-lg font-semibold tracking-tight">{s("tab.inbox")}</h1>
          <LangToggle lang={lang} label={s("word.language")} />
        </div>
      </header>

      <main className="mx-auto grid max-w-120 gap-4 px-4 py-4">
        {data === null ? (
          <Card role="alert" className="border-bad/50">
            <p className="font-semibold">{s("state.inbox_error")}</p>
            <p className="text-sm text-muted">{s("state.orders_error_hint")}</p>
            <div><RetryButton label={s("action.retry")} /></div>
          </Card>
        ) : (
          <>
            {data.noCredit ? <CreditBanner lang={lang} /> : null}
            <Summary view={data.view} filter={filter} lang={lang} />
            {/* a filter is for finding people: keep the results right under the chips */}
            {filter ? null : <PasteBox lang={lang} names={data.names} />}
            {data.view.rows.length === 0 ? (
              <Card>
                {filter ? (
                  <>
                    <p className="font-semibold">{s("inbox.no_match")}</p>
                    <div><Link href="/inbox" className="font-semibold underline underline-offset-4">{s("inbox.show_all")}</Link></div>
                  </>
                ) : (
                  <>
                    <p className="font-semibold">{s("state.inbox_empty")}</p>
                    <p className="text-muted">{s("state.inbox_empty_hint")}</p>
                  </>
                )}
              </Card>
            ) : (
              <Card className="gap-0 p-0">
                <ul aria-label={s("tab.inbox")} className="divide-y divide-hairline">
                  {data.view.rows.map((r) => (
                    <CustomerItem key={r.id} row={r} lang={lang} time={when(r.last.sentAt, lang, now)} />
                  ))}
                </ul>
              </Card>
            )}
            <AutoRefresh />
          </>
        )}
      </main>
    </>
  );
}

/** Last-24-hours line and the four chips. A chip filters to its customers; tapping it again shows all. */
function Summary({ view, filter, lang }: { view: InboxView; filter?: Filter; lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  return (
    <Card>
      <p className="tabular-nums">
        <span className="text-muted">{s("inbox.last_24h")}</span>{" "}
        <b>{view.day.messages}</b> {s("inbox.messages_from")} <b>{view.day.customers}</b> {s("inbox.customers")}
      </p>
      <nav aria-label={s("inbox.filters")} className="grid grid-cols-2 gap-2">
        {FILTERS.map((f) => {
          const on = filter === f;
          return (
            <Link
              key={f}
              href={on ? "/inbox" : `/inbox?f=${f}`}
              aria-current={on ? "true" : undefined}
              scroll={false}
              className={`flex min-h-11 min-w-0 items-center gap-2 rounded-control border px-3 py-1.5 text-sm leading-tight font-semibold transition-colors duration-[120ms] ${
                on ? "border-text bg-raised" : "border-hairline bg-surface hover:bg-raised"
              }`}
            >
              <Icon name={CHIP[f].icon} className={`size-4 ${view.counts[f] > 0 ? CHIP[f].tone : "text-muted"}`} />
              <b className="tabular-nums">{view.counts[f]}</b>
              <span>{s(CHIP[f].word)}</span>
            </Link>
          );
        })}
      </nav>
    </Card>
  );
}

/** One customer: open orders (or their latest message when there are none) and what needs her. Tap → their messages. */
function CustomerItem({ row, lang, time }: { row: CustomerRow; lang: Lang; time: string }) {
  const s = (k: StringKey) => t(lang, k);
  return (
    <li>
      <Link
        href={`/inbox/${row.id}`}
        aria-label={`${s("inbox.open_thread")}: ${row.name}`}
        className="grid gap-3 p-4 transition-colors duration-[120ms] hover:bg-raised focus-visible:bg-raised"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="min-w-0 font-semibold break-words">{row.name}</h2>
          <span className="flex shrink-0 items-center gap-1 text-sm text-muted tabular-nums">
            <time dateTime={row.last.sentAt}>{time}</time>
            <Icon name="arrow" className="size-4" />
          </span>
        </div>
        {row.orders.length > 0 ? (
          row.orders.map((o) => <OrderSummary key={o.id} order={o} lang={lang} />)
        ) : (
          <p className="line-clamp-2 text-muted break-words">{row.last.text ?? s("inbox.image")}</p>
        )}
        {row.flags.look || row.flags.questions ? (
          <div className="flex flex-wrap gap-2">
            {row.flags.look ? <StatusChip kind="message" value="needs_review" lang={lang} /> : null}
            {row.flags.questions ? (
              <span className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass.look}`}>
                <Icon name="question" className="size-4" />
                {s("filter.questions")}
              </span>
            ) : null}
          </div>
        ) : null}
      </Link>
    </li>
  );
}
