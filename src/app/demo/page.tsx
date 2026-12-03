"use client";
// P09 Try demo + P21 polish & error states: private copy of both seed shops, simulated phone on the left, Tonight + Inbox on the right.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { StatusChip } from "@/components/StatusChip";
import { detectAiBanner, formatApiError, type AiBannerKind, type ApiErrorBody } from "@/lib/demo";
import type { MessageStatus, PlanResult } from "@/lib/schemas";
import type { Lang } from "@/lib/strings";

type Shop = { id: string; name: string; business_type: string; expires_at: string };
type Msg = {
  id: string;
  direction: "in" | "out";
  channel: string;
  text: string | null;
  label: string | null;
  status: string;
  sent_at: string;
  ai_json?: { reason?: string | null } | null;
  customers?: { display_name: string } | null;
};
type State = {
  shop: Shop;
  shops: Shop[];
  date: string;
  plan: PlanResult;
  inbox: Msg[];
  phone: Msg[];
  messageCount: number;
};

const COPY = {
  en: {
    backHome: "Home",
    title: "Try demo",
    setupLink: "Set up your shop",
    settingUp: "Setting up your private demo…",
    loading: "Loading…",
    readingMsg: "Reading the message…",
    readingSamples: "Reading the sample chats…",
    resetting: "Resetting the demo…",
    phoneLabel: "Simulated customer phone",
    phoneEmpty: "Order as a customer, e.g. “nak 2 kotak seri muka esok”.",
    simTag: "simulated",
    draftTag: "draft, not sent",
    msgPlaceholder: "Type a customer message…",
    send: "Send",
    shopLabel: "Shop",
    pasteBtn: "Paste sample chats",
    resetBtn: "Reset demo",
    retryBtn: "Try again",
    privateNote: "Your private copy, deleted 24 hours after you start. Nothing here reaches a real customer.",
    tonightFor: "Tonight · for",
    revenue: "Revenue",
    cost: "Cost",
    profit: "Profit",
    make: "Make",
    buy: "Buy",
    stock: "Stock",
    reserved: "reserved",
    left: "left",
    restock: "Restock",
    planEmpty: "No pickups for tomorrow yet. Tap Paste sample chats or send a message on the phone.",
    inboxTitle: "Inbox",
    inboxCount: "messages · simulated ones not counted",
    inboxEmpty: "No messages yet.",
    unlabelled: "unlabelled",
    noCreditBanner: "AI credit used up. Your messages are still saved — try again later.",
    aiPausedBanner: "AI is temporarily paused. Messages are saved — try again in a moment.",
    badInputEmpty: "Type a message before sending.",
    badInputLong: "Message is too long (max 1000 characters).",
  },
  ms: {
    backHome: "Utama",
    title: "Cuba demo",
    setupLink: "Sediakan kedai",
    settingUp: "Menyediakan salinan demo peribadi…",
    loading: "Memuatkan…",
    readingMsg: "Membaca mesej…",
    readingSamples: "Membaca chat contoh…",
    resetting: "Menetapkan semula demo…",
    phoneLabel: "Telefon pelanggan simulasi",
    phoneEmpty: "Cuba tempah sebagai pelanggan, cth. “nak 2 kotak seri muka esok”.",
    simTag: "simulasi",
    draftTag: "draf, belum dihantar",
    msgPlaceholder: "Taip mesej pelanggan…",
    send: "Hantar",
    shopLabel: "Kedai",
    pasteBtn: "Tampal chat contoh",
    resetBtn: "Set semula demo",
    retryBtn: "Cuba lagi",
    privateNote: "Salinan peribadi anda, dipadam selepas 24 jam. Tiada apa dihantar kepada pelanggan sebenar.",
    tonightFor: "Malam ini · untuk",
    revenue: "Jualan",
    cost: "Kos",
    profit: "Untung",
    make: "Masak",
    buy: "Beli",
    stock: "Stok",
    reserved: "ditempah",
    left: "baki",
    restock: "Tambah stok",
    planEmpty: "Belum ada tempahan untuk esok. Tekan Tampal chat contoh atau hantar mesej di telefon.",
    inboxTitle: "Peti masuk",
    inboxCount: "mesej · mesej simulasi tidak dikira",
    inboxEmpty: "Belum ada mesej.",
    unlabelled: "belum berlabel",
    noCreditBanner: "Kredit AI sudah habis. Mesej anda masih disimpan — cuba lagi nanti.",
    aiPausedBanner: "AI berhenti sekejap. Mesej anda disimpan — cuba lagi sebentar lagi.",
    badInputEmpty: "Taip mesej dulu sebelum hantar.",
    badInputLong: "Mesej terlalu panjang (had 1000 aksara).",
  },
} as const;

const MESSAGE_STATUSES = new Set<MessageStatus>([
  "new",
  "processed",
  "needs_review",
  "ai_paused",
  "queued",
  "draft",
  "sent",
  "discarded",
  "failed",
]);

const rm = (n: number) => `RM${n.toFixed(2)}`;

class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | null;
  constructor(status: number, body: ApiErrorBody | null) {
    super(body?.error ?? `Request failed (${status})`);
    this.status = status;
    this.body = body;
  }
}

async function call<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(
      url,
      url.includes("/state")
        ? undefined
        : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) },
    );
  } catch {
    throw new ApiError(0, null);
  }
  const json = (await res.json().catch(() => null)) as ApiErrorBody | null;
  if (!res.ok) throw new ApiError(res.status, json);
  return json as T;
}

export default function DemoPage() {
  const [lang, setLang] = useState<Lang>("en");
  const c = COPY[lang];

  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState<string>();
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState<string>(COPY.en.settingUp);
  const [error, setError] = useState<{ status: number; body: ApiErrorBody | null } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [bannerOverride, setBannerOverride] = useState<AiBannerKind>(null);
  const [text, setText] = useState("");
  const [lastAction, setLastAction] = useState<(() => void) | null>(null);

  const load = useCallback(async (id: string) => setState(await call<State>(`/api/demo/state?shop=${encodeURIComponent(id)}`)), []);

  const run = useCallback(async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, body: e.body });
      } else {
        setError({ status: 500, body: { error: (e as Error).message } });
      }
    } finally {
      setBusy("");
    }
  }, []);

  // after start/reset the shop ids are new: stay on the shop with the same name
  const pick = useCallback((list: Shop[], name?: string) => {
    setShops(list);
    setShopId((list.find((s) => s.name === name) ?? list[0])?.id);
  }, []);

  const startDemo = useCallback(() => {
    setLastAction(() => startDemo);
    run(COPY.en.settingUp, async () => pick((await call<{ shops: Shop[] }>("/api/demo/start")).shops));
  }, [run, pick]);

  useEffect(() => {
    startDemo();
  }, [startDemo]);

  useEffect(() => {
    if (shopId) {
      setBannerOverride(null);
      run(COPY.en.loading, () => load(shopId));
    }
  }, [shopId, run, load]);

  const disabled = !!busy || !state;

  const send = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setInputError(c.badInputEmpty);
      return;
    }
    if (trimmed.length > 1000) {
      setInputError(c.badInputLong);
      return;
    }
    if (!shopId) return;
    setInputError(null);
    setLastAction(() => send);
    run(c.readingMsg, async () => {
      const res = await call<{ status?: string; review_reason?: string | null }>("/api/simulator", {
        shopId,
        text: trimmed,
      });
      const detected = detectAiBanner([res]);
      if (detected) setBannerOverride(detected);
      setText("");
      await load(shopId);
    });
  };

  const paste = () => {
    if (!shopId) return;
    setLastAction(() => paste);
    run(c.readingSamples, async () => {
      const res = await call<{ results?: Array<{ status?: string; review_reason?: string | null }> }>("/api/demo/paste", {
        shopId,
      });
      const detected = detectAiBanner(res.results ?? []);
      if (detected) setBannerOverride(detected);
      await load(shopId);
    });
  };

  const reset = () => {
    setBannerOverride(null);
    setLastAction(() => reset);
    run(c.resetting, async () =>
      pick((await call<{ shops: Shop[] }>("/api/demo/reset")).shops, state?.shop.name),
    );
  };

  const plan = state?.plan;
  const aiBanner: AiBannerKind = bannerOverride ?? detectAiBanner(state?.inbox ?? []);
  const planEmpty = plan ? plan.make.length === 0 && plan.shopping.length === 0 && plan.stock.length === 0 && plan.revenue === 0 : false;

  return (
    <div className="min-h-dvh bg-canvas text-text">
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center text-sm text-muted transition-colors hover:text-text"
            >
              ← {c.backHome}
            </Link>
            <h1 className="truncate text-base font-semibold tracking-tight sm:text-lg">{c.title}</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/setup"
              className="inline-flex min-h-10 items-center rounded-control border border-hairline bg-surface px-3 text-xs font-semibold text-text transition-colors hover:bg-raised sm:text-sm"
            >
              {c.setupLink}
            </Link>
            <div
              className="inline-flex rounded-control border border-hairline bg-surface p-0.5"
              role="group"
              aria-label="Language"
            >
              {(["ms", "en"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLang(l)}
                  className={`min-h-9 cursor-pointer rounded-[8px] px-2.5 text-xs font-semibold transition-colors ${
                    lang === l ? "bg-text text-canvas" : "text-muted hover:text-text"
                  }`}
                >
                  {l === "ms" ? "BM" : "EN"}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-5 p-4 md:flex-row md:items-start">
        {/* Fake phone: messages here are simulated, labelled and never counted */}
        <section
          aria-label={c.phoneLabel}
          className="flex h-[440px] w-full shrink-0 flex-col overflow-hidden rounded-[1.5rem] border border-hairline bg-surface md:sticky md:top-20 md:h-[640px] md:w-84"
        >
          <header className="border-b border-hairline bg-raised px-4 py-3">
            <p className="truncate font-semibold text-text">{state?.shop.name ?? "…"}</p>
            <p className="text-xs text-muted">{c.phoneLabel}</p>
          </header>

          <ol className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3 text-sm">
            {state?.phone.length === 0 && (
              <li className="rounded-control border border-dashed border-hairline p-3 text-center text-xs text-muted">
                {c.phoneEmpty}
              </li>
            )}
            {state?.phone.map((m) => (
              <li
                key={m.id}
                className={`max-w-[88%] break-words rounded-card px-3.5 py-2.5 ${
                  m.direction === "in"
                    ? "self-end rounded-br-sm border border-ok/35 bg-ok/15 text-text"
                    : "self-start rounded-bl-sm border border-hairline bg-canvas text-text"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
                <p className="mt-1 text-[11px] uppercase tracking-wide text-muted">
                  {c.simTag}
                  {m.direction === "out" && m.status === "draft" ? ` · ${c.draftTag}` : ""}
                </p>
              </li>
            ))}
          </ol>

          <form
            className="grid gap-1.5 border-t border-hairline bg-raised/60 p-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            {inputError && (
              <p role="alert" className="px-1 text-xs text-bad">
                {inputError}
              </p>
            )}
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="phone-input">
                {c.msgPlaceholder}
              </label>
              <input
                id="phone-input"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (inputError) setInputError(null);
                }}
                maxLength={1050}
                disabled={disabled}
                className="min-h-11 min-w-0 flex-1 rounded-control border border-muted bg-canvas px-3 py-2 text-base text-text placeholder:text-muted focus-visible:border-focus sm:text-sm"
                placeholder={c.msgPlaceholder}
              />
              <Button type="submit" disabled={disabled || !text.trim()} className="shrink-0">
                {c.send}
              </Button>
            </div>
          </form>
        </section>

        {/* Seller workspace column */}
        <section className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="shop">
              {c.shopLabel}
            </label>
            <select
              id="shop"
              className="min-h-11 min-w-0 flex-1 rounded-control border border-muted bg-surface px-3 py-2 text-base text-text sm:flex-none sm:text-sm"
              value={shopId ?? ""}
              onChange={(e) => setShopId(e.target.value)}
              disabled={!!busy || !shops.length}
            >
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Button onClick={paste} disabled={disabled}>
              {c.pasteBtn}
            </Button>
            <Button variant="secondary" onClick={reset} disabled={!!busy || !shops.length}>
              {c.resetBtn}
            </Button>
          </div>

          {busy && (
            <p role="status" className="text-sm text-muted">
              {busy}
            </p>
          )}

          {aiBanner === "no_credit" && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-card border border-bad/45 bg-bad/10 px-4 py-3 text-sm text-bad"
            >
              <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
              <p className="min-w-0 break-words">{c.noCreditBanner}</p>
            </div>
          )}

          {aiBanner === "ai_paused" && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-card border border-look/45 bg-look/10 px-4 py-3 text-sm text-look"
            >
              <Icon name="clock" className="mt-0.5 size-4 shrink-0" />
              <p className="min-w-0 break-words">{c.aiPausedBanner}</p>
            </div>
          )}

          {error && (
            <Card role="alert" className="border-bad/50 bg-bad/10">
              <div className="flex items-start gap-2.5 text-sm text-bad">
                <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
                <p className="min-w-0 break-words">{formatApiError(error.status, error.body, lang)}</p>
              </div>
              {lastAction && (
                <div>
                  <Button variant="secondary" onClick={() => lastAction()}>
                    {c.retryBtn}
                  </Button>
                </div>
              )}
            </Card>
          )}

          <p className="text-xs text-muted">{c.privateNote}</p>

          {state && plan && (
            <Card>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {c.tonightFor} {state.date}
                </h2>
              </div>
              <div className="grid gap-0.5">
                <p className="text-sm text-muted tabular-nums">
                  {c.revenue} {rm(plan.revenue)} − {c.cost} {rm(plan.cost)}
                </p>
                <p className="text-3xl font-bold tracking-tight tabular-nums">{rm(plan.profit)}</p>
                <p className="text-xs text-muted">{c.profit}</p>
              </div>

              {planEmpty && (
                <p className="rounded-control border border-dashed border-hairline px-3 py-2.5 text-sm text-muted">
                  {c.planEmpty}
                </p>
              )}

              {plan.make.length > 0 && (
                <div className="grid gap-1.5 border-t border-hairline pt-3">
                  <h3 className="text-sm font-semibold">{c.make}</h3>
                  <ul className="divide-y divide-hairline text-sm">
                    {plan.make.map((m) => (
                      <li key={m.item_id} className="flex items-baseline gap-2.5 py-1.5">
                        <b className="min-w-[2.5ch] text-lg tabular-nums">{m.qty}</b>
                        <span className="min-w-0 break-words">
                          {m.name} <span className="text-muted">{m.unit}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.shopping.length > 0 && (
                <div className="grid gap-1.5 border-t border-hairline pt-3">
                  <h3 className="text-sm font-semibold">{c.buy}</h3>
                  <ul className="divide-y divide-hairline text-sm">
                    {plan.shopping.map((s) => (
                      <li key={s.ingredient_id} className="flex items-baseline justify-between gap-3 py-1.5">
                        <span className="min-w-0 break-words">
                          <b className="tabular-nums">{s.need}</b> {s.buy_unit} {s.name}
                        </span>
                        <span className="shrink-0 text-muted tabular-nums">{rm(s.cost)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.stock.length > 0 && (
                <div className="grid gap-1.5 border-t border-hairline pt-3">
                  <h3 className="text-sm font-semibold">{c.stock}</h3>
                  <ul className="divide-y divide-hairline text-sm">
                    {plan.stock.map((s) => (
                      <li key={s.item_id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                        <span className="min-w-0 break-words font-medium">{s.name}</span>
                        <span className="text-xs text-muted tabular-nums">
                          {s.reserved} {c.reserved} · {s.left} {c.left}
                          {s.restock ? (
                            <span className="ml-2 rounded-full border border-look/45 bg-look/10 px-2 py-0.5 font-semibold text-look">
                              {c.restock}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}

          {state && (
            <Card>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{c.inboxTitle}</h2>
                <span className="text-xs text-muted tabular-nums">
                  {state.messageCount} {c.inboxCount}
                </span>
              </div>

              {state.inbox.length === 0 ? (
                <p className="rounded-control border border-dashed border-hairline px-3 py-2.5 text-sm text-muted">
                  {c.inboxEmpty}
                </p>
              ) : (
                <ul className="divide-y divide-hairline text-sm">
                  {state.inbox.map((m) => (
                    <li key={m.id} className="grid gap-1.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <b className="truncate">{m.customers?.display_name ?? "?"}</b>
                          {m.channel === "simulator" && (
                            <span className="rounded-full border border-hairline bg-raised px-2 py-0.5 text-xs text-muted">
                              {c.simTag}
                            </span>
                          )}
                          <span className="text-xs text-muted">{m.label ?? c.unlabelled}</span>
                        </div>
                        {MESSAGE_STATUSES.has(m.status as MessageStatus) ? (
                          <StatusChip kind="message" value={m.status as MessageStatus} lang={lang} />
                        ) : (
                          <span className="text-xs text-muted">{m.status}</span>
                        )}
                      </div>
                      <p className="break-words text-text-2">{m.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </section>
      </main>
    </div>
  );
}
