// Public order tracking: /track/<order token> shows that order, /track/<customer token> that customer's recent orders.
// No login. Reads only what loadTrack returns: shop name and bot, items, pickup time, status, total, pay state. Never names or phones.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { serverDb } from "@/lib/serverDb";
import { t, type StringKey } from "@/lib/strings";
import { loadTrack, STAGES, type Track } from "@/lib/tracker";
import { pickup, rm } from "../../(app)/inbox/format";

export const metadata: Metadata = { title: "Order status · KedaiAgent", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const STEPS: Track[] = [...STAGES, "collected"];

export default async function TrackPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string }>;
}) {
  const lang = toLang((await searchParams).lang ?? (await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const view = await loadTrack(serverDb(), (await params).token).catch((e) => {
    console.error("track: load failed", e);
    return undefined; // DB trouble: the page says the link can't be shown, not a 404
  });
  if (view === null) notFound(); // unknown or malformed token
  const other = lang === "ms" ? "en" : "ms";

  return (
    <main className="mx-auto grid w-full max-w-120 gap-4 px-4 py-8">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">{s("trackpage.title")}</p>
          <h1 className="text-2xl font-semibold break-words">{view?.shop ?? "KedaiAgent"}</h1>
        </div>
        <a href={`?lang=${other}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-hairline px-3 text-sm font-semibold">
          {other === "en" ? "English" : "BM"}
        </a>
      </header>

      {!view ? (
        <Card><p>{s("trackpage.none")}</p></Card>
      ) : (
        view.orders.map((o, i) => (
          <Card key={i}>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <Icon name="clock" className="size-4" />
              {o.pickupAt ? `${s("trackpage.pickup")} ${pickup(o.pickupAt, lang)}` : s("inbox.no_pickup")}
            </p>
            <ul className="grid gap-1">
              {o.lines.map((l) => (
                <li key={l.item} className="flex gap-2 break-words">
                  <b className="min-w-6 text-right tabular-nums">{l.qty}</b>
                  <span aria-hidden="true" className="text-muted">×</span>
                  <span className="min-w-0">{l.item}</span>
                </li>
              ))}
            </ul>
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold tabular-nums">{s("trackpage.total")} {rm(o.total)}</span>
              <span className={`text-sm font-semibold ${o.pay === "paid" ? "text-ok" : "text-muted"}`}>
                {s(o.pay === "check" ? "trackpage.pay_check" : `pay.${o.pay}`)}
              </span>
            </p>
            {o.track === "cancelled" ? (
              <p className="flex items-center gap-1.5 font-semibold"><Icon name="x" className="size-4" />{s("track.cancelled")}</p>
            ) : (
              <ol className="grid grid-cols-4 gap-1" aria-label={s("trackpage.title")}>
                {STEPS.map((step, n) => {
                  const done = n <= STEPS.indexOf(o.track);
                  return (
                    <li key={step} aria-current={step === o.track ? "step" : undefined} className="grid gap-1 text-center">
                      <span className={`h-1.5 rounded-full ${done ? "bg-ok" : "bg-sunken"}`} />
                      <span className={`text-xs break-words ${step === o.track ? "font-semibold" : "text-muted"}`}>{s(`track.${step}`)}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        ))
      )}
      {view?.bot ? (
        <a href={`https://t.me/${encodeURIComponent(view.bot)}`} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 justify-self-start font-semibold underline underline-offset-4">
          {s("trackpage.contact")}
        </a>
      ) : null}
    </main>
  );
}
