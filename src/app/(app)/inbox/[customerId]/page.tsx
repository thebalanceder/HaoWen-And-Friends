import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { LangToggle } from "@/components/LangToggle";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { serverDb } from "@/lib/serverDb";
import { t, type StringKey } from "@/lib/strings";
import { AutoRefresh } from "../AutoRefresh";
import { when } from "../format";
import { loadInbox, loadInboxView } from "../inbox";
import { MessageItem } from "../MessageItem";
import { OrderSummary } from "../OrderSummary";
import { currentShopId } from "../shop";

export const metadata: Metadata = { title: "Inbox · KedaiAgent" };
export const dynamic = "force-dynamic";

/** One customer: their open orders on top, then every message newest first with one-tap relabel. */
export default async function ThreadPage({ params }: { params: Promise<{ customerId: string }> }) {
  const { customerId } = await params;
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const shopId = await currentShopId();
  const db = serverDb();
  const [thread] = await loadInbox(db, shopId, customerId);
  if (!thread) notFound();
  const row = (await loadInboxView(db, shopId)).rows.find((r) => r.id === customerId);
  const now = new Date();

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas">
        <div className="mx-auto flex min-h-14 max-w-120 items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-1">
            <Link
              href="/inbox"
              aria-label={s("tab.inbox")}
              className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-[120ms] hover:bg-surface"
            >
              <Icon name="arrow" className="size-5 rotate-180" />
            </Link>
            <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight">{thread.name}</h1>
          </div>
          <LangToggle lang={lang} label={s("word.language")} />
        </div>
      </header>

      <main className="mx-auto grid max-w-120 gap-4 px-4 py-4">
        <Card>
          <h2 className="font-semibold">{s("inbox.open_orders")}</h2>
          {row && row.orders.length > 0 ? (
            <div className="grid gap-4">
              {row.orders.map((o) => <OrderSummary key={o.id} order={o} lang={lang} />)}
            </div>
          ) : (
            <p className="text-muted">{s("inbox.no_orders")}</p>
          )}
        </Card>

        <Card>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">{s("tab.inbox")}</h2>
            <p className="text-sm text-muted tabular-nums">{thread.messages.length} {s("inbox.messages")}</p>
          </div>
          <ul className="divide-y divide-hairline">
            {thread.messages.map((m) => (
              <MessageItem key={`${m.id}:${m.label}:${m.labelBy}:${m.status}`} m={m} lang={lang} time={when(m.sentAt, lang, now)} />
            ))}
          </ul>
        </Card>
        <AutoRefresh />
      </main>
    </>
  );
}
