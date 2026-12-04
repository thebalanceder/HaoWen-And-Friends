import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Skeleton";
import { serverDb } from "@/lib/serverDb";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { AutoRefresh } from "./AutoRefresh";
import { CreditBanner } from "./CreditBanner";
import { when } from "./format";
import { creditOut, customerNames, loadInboxView, needsHer } from "./inbox";
import { InboxRows } from "./InboxRows";
import { InboxSplit } from "./InboxSplit";
import { PasteSheet, PasteTrigger } from "./PasteSheet";
import { RetryButton } from "./RetryButton";
import { currentShopId } from "./shop";

/** The inbox list stays mounted while threads change beside it (≥ 1024 px) or on top of it (phone). */
export default async function InboxLayout({ children }: { children: React.ReactNode }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  return (
    <InboxSplit
      list={
        <Suspense
          fallback={
            <>
              <PageHeader title={t(lang, "tab.inbox")} />
              <Skeleton label={t(lang, "inbox.loading")} lines={4} />
            </>
          }
        >
          <InboxList lang={lang} />
        </Suspense>
      }
    >
      {children}
    </InboxSplit>
  );
}

async function load() {
  try {
    const db = serverDb();
    const shopId = await currentShopId();
    const [view, names, noCredit] = await Promise.all([loadInboxView(db, shopId), customerNames(db, shopId), creditOut(db, shopId)]);
    return { view, names, noCredit };
  } catch (e) {
    console.error("inbox: load failed", e);
    return null;
  }
}

async function InboxList({ lang }: { lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  const data = await load();
  if (!data) {
    return (
      <>
        <PageHeader title={s("tab.inbox")} />
        <EmptyState tone="alert" icon="warn" title={s("state.inbox_error")} why={s("state.orders_error_hint")} actions={[<RetryButton key="r" label={s("action.retry")} />]} />
        <AutoRefresh />
      </>
    );
  }
  const { view, names, noCredit } = data;
  const now = new Date();
  // one source for the line and the chips: the same rows, no time window (simulator customers left out)
  const summary = `${view.people} ${s("inbox.customers")} · ${view.waiting > 0 ? `${view.waiting} ${s("inbox.waiting")}` : s("inbox.all_clear")}`;
  return (
    <>
      <PageHeader
        title={s("tab.inbox")}
        subtitle={view.rows.length > 0 ? <span className="tabular-nums">{summary}</span> : undefined}
        actions={view.rows.length > 0 ? <PasteTrigger label={s("paste.open")} /> : undefined}
      />
      {noCredit ? <CreditBanner lang={lang} /> : null}
      {view.rows.length === 0 ? (
        <EmptyState
          icon="inbox"
          title={s("inbox.empty_title")}
          why={s("inbox.empty_why")}
          actions={[
            <PasteTrigger key="p" variant="primary" label={s("paste.open")} />,
            <Link key="d" href="/demo" className={buttonClass("quiet")}>{s("shell.demo")}</Link>,
          ]}
        />
      ) : (
        <InboxRows rows={view.rows.map((r) => ({ ...r, time: when(r.last.sentAt, lang, now), waiting: needsHer(r) }))} counts={view.counts} lang={lang} />
      )}
      <PasteSheet lang={lang} names={names} />
      <AutoRefresh />
    </>
  );
}
