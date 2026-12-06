import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { loadDrafts } from "@/lib/replies";
import { loadReviews } from "@/lib/reviews";
import { Reviews } from "@/components/Reviews";
import { serverDb } from "@/lib/serverDb";
import { t, type StringKey } from "@/lib/strings";
import { DraftReply } from "../../tonight/DraftReply";
import { Avatar } from "../Avatar";
import { when } from "../format";
import { loadInbox, loadInboxView } from "../inbox";
import { MessageItem } from "../MessageItem";
import { OrderSummary } from "../OrderSummary";
import { RetryButton } from "../RetryButton";
import { SlipUpload } from "../SlipUpload";
import { currentShopId } from "../shop";

export const metadata: Metadata = { title: "Inbox · KedaiAgent" };
export const dynamic = "force-dynamic";

async function load(customerId: string) {
  try {
    const shopId = await currentShopId();
    const db = serverDb();
    const [[thread], view, drafts, reviews] = await Promise.all([loadInbox(db, shopId, customerId), loadInboxView(db, shopId), loadDrafts(db, shopId),
      loadReviews(db, shopId, customerId)]);
    if (!thread) return "missing" as const;
    return {
      shopId,
      thread,
      orders: view.rows.find((r) => r.id === customerId)?.orders ?? [],
      drafts: drafts.filter((d) => d.customerId === customerId),
      reviews,
    };
  } catch (e) {
    console.error("inbox: thread load failed", e);
    return null;
  }
}

/** One customer: open orders, drafts waiting on her tap, then every message newest first with one-tap relabel.
 *  A page of its own on phones (with a back button); the right pane from 1024 px. */
export default async function ThreadPage({ params }: { params: Promise<{ customerId: string }> }) {
  const { customerId } = await params;
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const data = await load(customerId);
  if (data === "missing") notFound();
  const now = new Date();

  const back = (
    <Link
      href="/inbox"
      aria-label={s("inbox.back")}
      className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-[120ms] hover:bg-raised lg:hidden"
    >
      <Icon name="arrow" className="size-5 rotate-180" />
    </Link>
  );

  if (!data) {
    return (
      <div className="mx-auto grid max-w-180 gap-4 px-4 py-6 sm:px-6 lg:px-8">
        {back}
        <EmptyState tone="alert" icon="warn" title={s("state.inbox_error")} why={s("state.orders_error_hint")} actions={[<RetryButton key="r" label={s("action.retry")} />]} />
      </div>
    );
  }
  const { shopId, thread, orders, drafts, reviews } = data;

  return (
    <div className="mx-auto grid max-w-180 gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex items-center gap-3">
        {back}
        <Avatar name={thread.name} big />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold">{thread.name}</h1>
          <p className="text-sm text-muted tabular-nums">{thread.messages.length} {s(thread.messages.length === 1 ? "inbox.message" : "inbox.messages")}</p>
        </div>
      </header>

      <section aria-labelledby="open-orders" className="grid gap-3">
        <h2 id="open-orders" className="text-xl font-semibold">{s("inbox.open_orders")}</h2>
        {orders.length > 0 ? (
          <Card className="gap-0 divide-y divide-hairline py-0">
            {orders.map((o) => <div key={o.id} className="py-4"><OrderSummary order={o} lang={lang} /></div>)}
          </Card>
        ) : (
          <p className="text-muted">{s("inbox.no_orders")}</p>
        )}
        <Card><SlipUpload lang={lang} shopId={shopId} customerId={customerId} /></Card>
      </section>
      <Reviews r={reviews} lang={lang} quiet />

      {drafts.length > 0 ? (
        <section aria-labelledby="drafts" className="grid gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="drafts" className="text-xl font-semibold">{s("inbox.drafts")}</h2>
            <p className="text-sm text-muted">{s("inbox.drafts_note")}</p>
          </div>
          {drafts.map((d) => (
            <DraftReply key={d.id} id={d.id} text={d.text} phone={d.phone} simulated={d.simulated} telegram={d.telegram} lang={lang} />
          ))}
        </section>
      ) : null}

      <section aria-labelledby="thread" className="grid gap-3">
        <h2 id="thread" className="text-xl font-semibold">{s("inbox.thread")}</h2>
        <Card>
          <ul className="divide-y divide-hairline">
            {thread.messages.map((m) => (
              <MessageItem key={`${m.id}:${m.label}:${m.labelBy}:${m.status}`} m={m} lang={lang} time={when(m.sentAt, lang, now)} />
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}
