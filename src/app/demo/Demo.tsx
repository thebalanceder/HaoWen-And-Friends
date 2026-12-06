"use client";
// P09 Try demo, U7 redesign: a private copy of both seed shops per visitor. Desktop: the simulated customer phone on a
// dark stage next to the live seller view. Phone: one at a time behind a Pelanggan / Penjual switch.
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { LangToggle } from "@/components/LangToggle";
import { Skeleton } from "@/components/Skeleton";
import { StatCard } from "@/components/StatCard";
import { StatusChip } from "@/components/StatusChip";
import { result as slipResult } from "@/app/(app)/inbox/SlipUpload";
import { reasonKey } from "@/app/(app)/tonight/reasons";
import { demoSteps, detectAiBanner, formatApiError, SAMPLE_FORM_CSV, type AiBannerKind, type ApiErrorBody } from "@/lib/demo";
import { parseCsv } from "@/lib/formCsv";
import type { MatchResult } from "@/lib/payments";
import type { Label, PlanResult } from "@/lib/schemas";
import { t, type Lang, type StringKey } from "@/lib/strings";
import "./demo.css";

type Shop = { id: string; name: string; business_type: string; expires_at: string };
type Msg = {
  id: string; direction: "in" | "out"; channel: string; text: string | null; label: string | null;
  status: string; sent_at: string; ai_json?: { reason?: string | null } | null; customers?: { display_name: string } | null;
};
type State = { shop: Shop; shops: Shop[]; date: string; plan: PlanResult; inbox: Msg[]; phone: Msg[]; messageCount: number };

// What a customer might send, per seed shop. Customer words are never translated.
const CHIPS: Record<string, string[]> = {
  "Kuih Kak Ani": ["Nak 2 kotak seri muka, ambil esok petang", "Karipap 5 bungkus untuk esok pagi", "Kuih lapis ada lagi esok?"],
  "Bundle Ayu": ["Nak tudung sarung hitam 1, ambil esok", "Kemeja putih L ada lagi?", "Seluar slack kelabu 1, esok COD"],
};
type Mode = "whatsapp" | "telegram" | "csv";
const MODES: { mode: Mode; icon: "copy" | "arrow" | "list"; tone: string }[] = [
  { mode: "whatsapp", icon: "copy", tone: "bg-[#075e54]" },
  { mode: "telegram", icon: "arrow", tone: "bg-[#229ed9]" },
  { mode: "csv", icon: "list", tone: "bg-[#673ab7]" },
];
type TgLine = { id: string; me: boolean; text: string | null; at: string };
const LABELS = new Set<string>(["order", "change", "cancel", "payment", "question", "complaint", "other"]);

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const rm = (n: number) => `RM${n.toFixed(2)}`;
const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

type Failure = { status: number; body: ApiErrorBody | null };
type Paused = { status?: string; review_reason?: string | null };

// P21 error handling: keep the status and body so formatApiError can explain it in BM/EN; 0 = no connection.
async function call<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, url.includes("/state")
      ? undefined
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  } catch {
    throw { status: 0, body: null } satisfies Failure;
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw { status: res.status, body: json as ApiErrorBody | null } satisfies Failure;
  return json as T;
}
const toFailure = (e: unknown): Failure =>
  typeof (e as Failure)?.status === "number" ? (e as Failure) : { status: 500, body: null };

/** Counts up to `value` over ~700 ms; jumps straight there for reduced motion. */
function useCountUp(value: number) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value);
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 700);
      setShown(start + (value - start) * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

/** Ids seen on the previous render: anything not in it is new and slides in. Nothing slides on first load. */
function useFresh(ids: string[]) {
  const seen = useRef<Set<string> | null>(null);
  const prev = seen.current;
  useEffect(() => {
    seen.current = new Set(ids);
  });
  return (id: string) => (prev && !prev.has(id) ? "demo-in" : "");
}

export function Demo({ lang, shop }: { lang: Lang; shop?: string }) {
  const s = (k: StringKey) => t(lang, k);
  const [shopId, setShopId] = useState<string>();
  const [shops, setShops] = useState<Shop[]>([]);
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState<"start" | "load" | "send" | "paste" | "csv" | "slip" | "reset" | "">("start");
  const [error, setError] = useState<Failure>();
  const [bannerOverride, setBannerOverride] = useState<AiBannerKind>(null);
  const [text, setText] = useState("");
  const [view, setView] = useState<"customer" | "seller">("customer");
  const [mode, setMode] = useState<Mode>("whatsapp");
  // the bot's replies are never stored, so the Telegram chat lives here; approved drafts join it from the server
  const [tg, setTg] = useState<TgLine[]>([]);
  const [csvCount, setCsvCount] = useState<number>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [unseen, setUnseen] = useState(0);
  const [toast, setToast] = useState<"" | "order" | "message">("");
  // Approve / discard are local only: the demo has no real customer, so nothing is ever sent.
  // id -> the text the visitor approved: a draft's text is rebuilt from the order, which a later change or cancel rewrites (#208)
  const [approved, setApproved] = useState<Map<string, string>>(new Map());
  const [discarded, setDiscarded] = useState<Set<string>>(new Set());
  // Edit is local too: the edited text replaces the draft here and is what Approve "sends"
  const [edited, setEdited] = useState<Map<string, string>>(new Map());
  const [editing, setEditing] = useState<{ id: string; text: string }>();
  const [slip, setSlip] = useState<MatchResult & { customer: string }>();
  const retry = useRef<() => void>(() => {});

  const load = useCallback(async (id: string) => setState(await call<State>(`/api/demo/state?shop=${id}`)), []);
  const run = useCallback(async (kind: typeof busy, fn: () => Promise<unknown>, again: () => void) => {
    setBusy(kind);
    setError(undefined);
    retry.current = again;
    try {
      await fn();
      return true;
    } catch (e) {
      setError(toFailure(e));
      return false;
    } finally {
      setBusy("");
    }
  }, []);
  // after start/reset the shop ids are new: stay on the shop with the same name
  const pick = useCallback((list: Shop[], name?: string) => {
    setShops(list);
    setShopId((list.find((x) => x.name === name) ?? list[0])?.id);
  }, []);

  const start = useCallback(() => {
    // open on the food shop: its chips and plan tell the story best
    // ?shop=kuih-kak-ani (landing cards) picks by slugged name, since ids are per-visitor copies
    run("start", async () => {
      const list = (await call<{ shops: Shop[] }>("/api/demo/start")).shops;
      pick(list, list.find((x) => slug(x.name) === shop)?.name ?? "Kuih Kak Ani");
    }, () => start());
  }, [run, pick, shop]);
  // once only: a second start (dev double effects) makes new shops and orphans the first ids mid-load
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) start();
    started.current = true;
  }, [start]);
  useEffect(() => {
    if (shopId) run("load", () => load(shopId), () => load(shopId).catch((e) => setError(toFailure(e))));
  }, [shopId, run, load]);

  const send = async (message: string) => {
    if (!shopId || !message.trim()) return;
    let order = false;
    let counted = true;
    const ok = await run("send", async () => {
      if (mode === "telegram") {
        const at = new Date().toISOString(); // before the call, so the draft made on the server sorts after it
        const res = await call<{ replies: string[]; outcome: { kind: string; result?: { order_id: string | null } & Paused } }>(
          "/api/demo/telegram", { shopId, text: message.trim() });
        setTg((l) => [...l, { id: `${at}-me`, me: true, text: message.trim(), at },
          ...res.replies.map((r, i) => ({ id: `${at}-${i}`, me: false, text: r, at }))]);
        counted = !!res.outcome.result;
        order = !!res.outcome.result?.order_id;
        if (res.outcome.result) setBannerOverride(detectAiBanner([res.outcome.result]));
      } else {
        const res = await call<{ order_id: string | null } & Paused>("/api/simulator", { shopId, text: message.trim() });
        order = !!res.order_id;
        setBannerOverride(detectAiBanner([res]));
      }
      setText("");
      await load(shopId);
    }, () => send(message));
    if (ok && counted && view === "customer") {
      setToast(order ? "order" : "message");
      setUnseen((n) => n + 1);
    }
  };
  const paste = () => shopId && run("paste", async () => {
    const res = await call<{ results?: Paused[] }>("/api/demo/paste", { shopId });
    setBannerOverride(detectAiBanner(res.results ?? []));
    await load(shopId);
  }, paste);
  const importCsv = (csv: string) => shopId && run("csv", async () => {
    // contract from the csv-form-import PR: same response shape as /api/demo/paste
    const res = await call<{ results?: Paused[] }>("/api/demo/csv", { shopId, csv });
    setCsvCount(res.results?.length ?? 0);
    setBannerOverride(detectAiBanner(res.results ?? []));
    await load(shopId);
  }, () => importCsv(csv));
  const sendSlip = (kind: "matched" | "mismatch" | "duplicate") => shopId && run("slip", async () => {
    setSlip(await call<MatchResult & { customer: string }>("/api/demo/slip", { shopId, kind }));
    await load(shopId);
  }, () => sendSlip(kind));
  const changeShop = (id: string) => {
    setShopId(id);
    setTg([]);
    setCsvCount(undefined);
    setSlip(undefined);
  };
  const reset = () => run("reset", async () => {
    pick((await call<{ shops: Shop[] }>("/api/demo/reset")).shops, state?.shop.name);
    setBannerOverride(null);
    setApproved(new Map());
    setDiscarded(new Set());
    setEdited(new Map());
    setEditing(undefined);
    setSlip(undefined);
    setToast("");
    setUnseen(0);
    setTg([]);
    setCsvCount(undefined);
  }, reset);
  const showSeller = () => {
    setView("seller");
    setToast("");
    setUnseen(0);
  };

  const plan = state?.plan;
  const phone = (state?.phone ?? []).map((m) => (approved.has(m.id) ? { ...m, text: approved.get(m.id)! } : m));
  const inbox = state?.inbox ?? [];
  // each draft answers the customer message just before it
  const drafts = phone.flatMap((m, i) => {
    if (m.direction !== "out" || m.status !== "draft" || discarded.has(m.id)) return [];
    const asked = phone.slice(0, i).reverse().find((x) => x.direction === "in" && x.channel === m.channel);
    return [{ draft: edited.has(m.id) && !approved.has(m.id) ? { ...m, text: edited.get(m.id)! } : m, asked }];
  });
  const profit = useCountUp(plan?.profit ?? 0);
  const fresh = useFresh([...inbox.map((m) => m.id), ...drafts.map((d) => d.draft.id)]);

  const done = demoSteps(phone, inbox, approved);
  const steps = [
    { title: s("demo.step_chat"), hint: s("demo.step_chat_hint"), done: done[0] },
    { title: s("demo.step_order"), hint: s("demo.step_order_hint"), done: done[1] },
    { title: s("demo.step_approve"), hint: s("demo.step_approve_hint"), done: done[2] },
  ];
  const current = steps.findIndex((x) => !x.done);
  const locale = lang === "ms" ? "ms-MY" : "en-MY";
  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const day = state ? new Date(`${state.date}T00:00:00`).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }) : "";
  const chips = CHIPS[state?.shop.name ?? ""] ?? CHIPS["Kuih Kak Ani"];
  const disabled = !!busy || !state;
  const failedEmpty = error && !state;
  const aiBanner = bannerOverride ?? detectAiBanner(inbox);
  const tone = MODES.find((x) => x.mode === mode)!.tone;
  // shortcut: bot lines use the browser clock, drafts the server's; a skewed clock can misorder them
  const tgChat = [...tg, ...phone.filter((m) => m.channel === "telegram" && approved.has(m.id))
    .map((m) => ({ id: m.id, me: false, text: m.text, at: m.sent_at }))].sort((a, b) => a.at.localeCompare(b.at));
  const csvRows = parseCsv(SAMPLE_FORM_CSV[state?.shop.name ?? ""] ?? "");
  const chatEnd = useRef<HTMLOListElement>(null);
  const lines = mode === "telegram" ? tgChat.length : phone.length;
  // keep the newest message in view, as a chat app does
  useEffect(() => {
    chatEnd.current?.scrollTo({ top: chatEnd.current.scrollHeight });
  }, [lines, busy, mode]);
  const stockShop = state?.shop.business_type === "sell_from_stock";

  return (
    <div className="min-h-dvh bg-text pb-10">
      <div className="theme-dark">
        <header className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-control text-text">
              <Image src="/logo-dark.png" alt="KedaiAgent" width={1052} height={220} priority className="h-8 w-auto" />
            </Link>
            <span className="hidden rounded-full bg-raised px-3 py-1 text-sm text-muted sm:inline">{s("demo.sample_data")}</span>
          </div>
          <nav className="flex items-center gap-2">
            <Link href="/" className="hidden min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-muted hover:text-text md:inline-flex">
              <Icon name="arrow" className="size-4 rotate-180" />
              {s("demo.back")}
            </Link>
            <button type="button" onClick={reset} disabled={!!busy || !shops.length} aria-busy={busy === "reset" || undefined}
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-hairline-2 px-3 text-sm font-semibold text-text hover:border-text-2 disabled:cursor-not-allowed disabled:opacity-45">
              <Icon name="swap" className={`size-4 ${busy === "reset" ? "motion-safe:animate-spin" : ""}`} />
              <span className="sr-only sm:not-sr-only">{s("demo.replay")}</span>
            </button>
            <LangToggle lang={lang} label={s("word.language")} />
          </nav>
        </header>

        <section className="mx-auto grid max-w-7xl gap-5 px-4 pb-6 pt-2 sm:px-6 lg:grid-cols-[1fr_auto] lg:items-end lg:px-8 lg:pb-8 lg:pt-6">
          <div className="max-w-xl">
            <h1 className="text-balance font-display text-2xl font-semibold text-text sm:text-4xl">{s("demo.title")}</h1>
            <p className="mt-2 text-muted sm:text-lg">{s("demo.sub")}</p>
          </div>
          <ol className="grid grid-cols-3 gap-2">
            {steps.map((st, i) => (
              <li key={st.title} aria-current={i === current ? "step" : undefined}
                className={`flex min-h-11 items-center gap-2 rounded-control border px-2 py-2 sm:px-3 ${i === current ? "border-highlight bg-surface" : "border-hairline bg-surface/60"}`}>
                <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full text-sm font-semibold ${st.done ? "bg-ok text-canvas" : i === current ? "bg-highlight text-canvas" : "bg-raised text-muted"}`}>
                  {st.done ? <Icon name="check" className="size-4" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-text">{st.title}<span className="sr-only">{st.done ? " ✓" : ""}</span></span>
                  <span className="hidden text-sm text-muted lg:block">{st.hint}</span>
                </span>
              </li>
            ))}
          </ol>

          {/* phone only: one view at a time */}
          <div role="group" aria-label={s("demo.view")} className="grid grid-cols-2 rounded-full border border-hairline bg-surface p-1 lg:hidden">
            {(["customer", "seller"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => (v === "seller" ? showSeller() : setView(v))}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full text-base font-semibold transition-colors duration-[120ms] ${view === v ? "bg-text text-canvas" : "text-muted"}`}>
                <Icon name={v === "customer" ? "hand" : "shop"} className="size-4" />
                {s(v === "customer" ? "demo.customer" : "demo.seller")}
                {v === "seller" && unseen > 0 && (
                  <span className="grid min-w-6 place-items-center rounded-full bg-alert px-1.5 text-sm font-semibold text-canvas tabular-nums">{unseen}</span>
                )}
              </button>
            ))}
          </div>
          {toast && view === "customer" && (
            <div role="status" className="demo-in flex items-center justify-between gap-3 rounded-card border border-highlight bg-surface p-3 pl-4 lg:hidden">
              <p className="font-semibold text-text">{s(toast === "order" ? "demo.toast" : "demo.toast_message")}</p>
              <button type="button" onClick={showSeller}
                className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-control bg-highlight px-4 font-semibold text-canvas">
                {s("demo.toast_action")}
              </button>
            </div>
          )}
        </section>
      </div>

      <main className="mx-auto grid max-w-7xl items-start gap-8 px-4 sm:px-6 lg:grid-cols-[390px_1fr] lg:px-8">
        <div className={`${view === "customer" ? "grid" : "hidden"} min-w-0 gap-3 lg:sticky lg:top-4 lg:grid`}>
          <div className="theme-dark grid gap-2">
            <div role="group" aria-label={s("demo.mode")} className="grid grid-cols-3 gap-1 rounded-full border border-hairline bg-surface p-1">
              {MODES.map((x) => (
                <button key={x.mode} type="button" aria-pressed={mode === x.mode} onClick={() => setMode(x.mode)}
                  className={`inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold transition-colors duration-[120ms] ${mode === x.mode ? "bg-text text-canvas" : "text-muted hover:text-text"}`}>
                  <Icon name={x.icon} className="hidden size-4 shrink-0 sm:block" />
                  {x.mode === "csv" && <span className="sm:hidden lg:inline">{s("demo.mode_csv_short")}</span>}
                  <span className={`truncate ${x.mode === "csv" ? "hidden sm:inline lg:hidden" : ""}`}>{s(`demo.mode_${x.mode}` as StringKey)}</span>
                </button>
              ))}
            </div>
            <p className="text-sm text-muted">{s(`demo.how_${mode}` as StringKey)}</p>
          </div>

        {/* Simulated customer phone: messages here are labelled and never counted */}
        <section aria-label={s("demo.phone_label")}
          className="flex h-[600px] min-w-0 flex-col overflow-hidden rounded-card bg-raised lg:h-[min(740px,calc(100dvh-8rem))] lg:min-h-[520px] lg:rounded-[2.75rem] lg:border-[10px] lg:border-text-2">
          <header className={`flex items-center gap-3 px-4 py-3 text-white lg:pt-5 ${tone}`}>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-white/20 font-display font-semibold">
              {mode === "csv" ? <Icon name="list" className="size-5" /> : state ? initials(state.shop.name) : "…"}
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {mode === "csv" ? s("demo.csv_title") : state?.shop.name ?? "…"}{mode === "telegram" && ` · ${s("demo.tg_bot")}`}
              </p>
              <p className="truncate text-sm opacity-85">{mode === "csv" ? state?.shop.name ?? "…" : s(mode === "telegram" ? "demo.tg_sub" : "demo.phone_sub")}</p>
            </div>
          </header>

          {mode === "csv" ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
              <div className="overflow-x-auto rounded-card border border-hairline bg-canvas">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface text-muted">
                    <tr>{csvRows[0]?.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {csvRows.slice(1, 6).map((r, i) => (
                      <tr key={i}>{r.map((c, j) => <td key={j} className="whitespace-nowrap px-3 py-2 text-text">{c}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {csvCount !== undefined && (
                <p role="status" className="flex items-center gap-2 font-semibold text-ok">
                  <Icon name="check" className="size-5" />{csvCount} {s("demo.csv_done")}
                </p>
              )}
            </div>
          ) : (
            <ol ref={chatEnd} className="flex flex-1 flex-col gap-2 overflow-y-auto p-3" aria-live="polite">
              {state && (
                <li className="self-center rounded-full bg-surface px-3 py-0.5 text-sm text-muted">{s("demo.today")}</li>
              )}
              {mode === "whatsapp" ? (
                <>
                  {state && !phone.some((m) => m.channel !== "telegram") && (
                    <li className="m-auto max-w-[30ch] text-center text-muted">{s("demo.phone_empty")}</li>
                  )}
                  {phone.filter((m) => m.channel !== "telegram" && (m.direction === "in" || approved.has(m.id))).map((m) => (
                    <li key={m.id} className={`demo-in max-w-[85%] rounded-card px-3 py-2 ${m.direction === "in" ? "self-end rounded-br-sm bg-primary-soft" : "self-start rounded-bl-sm bg-surface"}`}>
                      <p className="whitespace-pre-line text-text">{m.text}</p>
                      <p className="mt-1 text-right text-sm text-muted tabular-nums">{s("demo.simulated")} · {time(m.sent_at)}</p>
                    </li>
                  ))}
                </>
              ) : (
                <>
                  {state && tgChat.length === 0 && (
                    <li className="m-auto grid max-w-[30ch] justify-items-center gap-3 text-center text-muted">
                      {s("demo.tg_empty")}
                      <button type="button" disabled={disabled} onClick={() => send("/start")}
                        className="min-h-11 cursor-pointer rounded-full bg-[#229ed9] px-6 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45">
                        {s("demo.tg_start")}
                      </button>
                    </li>
                  )}
                  {tgChat.map((m) => (
                    <li key={m.id} className={`demo-in max-w-[85%] rounded-card px-3 py-2 ${m.me ? "self-end rounded-br-sm bg-[#229ed9]/15" : "self-start rounded-bl-sm bg-surface"}`}>
                      <p className="whitespace-pre-line text-text">{m.text}</p>
                      <p className="mt-1 text-right text-sm text-muted tabular-nums">{s("demo.simulated")} · {time(m.at)}</p>
                    </li>
                  ))}
                </>
              )}
              {busy === "send" && (
                <li className="self-end text-sm text-muted" role="status">{s("demo.reading")}</li>
              )}
            </ol>
          )}

          <div className="grid gap-2 border-t border-hairline bg-canvas p-3">
            {mode === "csv" ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                <Button onClick={() => importCsv(SAMPLE_FORM_CSV[state?.shop.name ?? ""] ?? "")}
                  disabled={disabled || !csvRows.length} loading={busy === "csv"}>
                  <Icon name="list" className="size-4" />{s("demo.csv_sample")}
                </Button>
                <Button variant="secondary" disabled={disabled} onClick={() => fileInput.current?.click()}>
                  <Icon name="copy" className="size-4" />{s("demo.csv_upload")}
                </Button>
                <input ref={fileInput} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-hidden="true"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) importCsv(await file.text());
                  }} />
              </div>
            ) : (mode === "whatsapp" || tgChat.length > 0) && (
              <>
                <p className="text-sm font-medium text-muted">{s("demo.send_as_customer")}</p>
                <div className="flex flex-wrap gap-2">
                  {chips.map((c) => (
                    <button key={c} type="button" disabled={disabled} onClick={() => send(c)}
                      className="min-h-11 cursor-pointer rounded-full border border-primary/50 bg-surface px-3 text-left text-base text-primary hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-45">
                      {c}
                    </button>
                  ))}
                </div>
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
                  <label className="sr-only" htmlFor="phone-input">{s(mode === "telegram" ? "demo.tg_type" : "demo.type_message")}</label>
                  <input id="phone-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={disabled}
                    placeholder={s(mode === "telegram" ? "demo.tg_type" : "demo.type_message")}
                    className="min-h-11 min-w-0 flex-1 rounded-full border border-hairline-2 bg-surface px-4 text-base text-text placeholder:text-muted" />
                  <button disabled={disabled || !text.trim()} aria-label={s("demo.send")}
                    className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-white disabled:cursor-not-allowed disabled:opacity-45 ${tone}`}>
                    <Icon name="arrow" className="size-5" />
                  </button>
                </form>
              </>
            )}
          </div>
        </section>
        </div>

        {/* Live seller view: the same components as the app */}
        <section aria-label={s("demo.seller")}
          className={`${view === "seller" ? "grid" : "hidden"} min-w-0 gap-6 rounded-card bg-canvas p-4 text-text sm:p-6 lg:grid lg:rounded-[2rem] lg:p-8`}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl font-semibold">{s("demo.tonight")}</h2>
              <p className="text-muted">{state ? `${state.shop.name} · ${s("demo.for")} ${day}` : s("demo.setting_up")}</p>
            </div>
            {shops.length > 1 && (
              <label className="flex items-center gap-2 text-sm font-medium text-muted">
                {s("demo.shop")}
                <select value={shopId ?? ""} onChange={(e) => changeShop(e.target.value)} disabled={!!busy}
                  className="min-h-11 rounded-control border border-hairline-2 bg-surface px-3 text-base text-text">
                  {shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
            )}
          </div>

          {aiBanner && (
            <div role="status" className="flex items-start gap-3 rounded-control border border-look/45 bg-look/10 p-3 text-look">
              <Icon name="pause" className="mt-0.5 size-5" />
              <p className="min-w-0 break-words font-semibold">{s(aiBanner === "no_credit" ? "demo.banner_no_credit" : "demo.banner_ai_paused")}</p>
            </div>
          )}

          {error && state && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-bad/45 bg-alert-soft p-3 text-bad">
              <p><b>{s("demo.error")}.</b> {formatApiError(error.status, error.body, lang)}</p>
              <Button variant="secondary" onClick={() => retry.current()}>{s("action.retry")}</Button>
            </div>
          )}

          {failedEmpty ? (
            <EmptyState tone="alert" icon="warn" title={s("demo.error")} why={formatApiError(error.status, error.body, lang)}
              actions={[<Button key="r" onClick={() => retry.current()}>{s("action.retry")}</Button>]} />
          ) : !state || !plan ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Skeleton label={s("demo.setting_up")} lines={2} />
              <Skeleton label={s("demo.setting_up")} lines={2} />
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr]">
                <StatCard hero label={s("demo.profit_tonight")} value={rm(profit)}
                  comparison={`${s(stockShop ? "demo.profit_cost_stock" : "demo.profit_cost")} ${rm(plan.cost)}`} />
                <div className="grid gap-3">
                  <StatCard label={s("demo.revenue")} value={rm(plan.revenue)} />
                  <StatCard label={s(stockShop ? "demo.to_pack" : "demo.to_make")}
                    value={stockShop ? plan.stock.reduce((n, x) => n + x.reserved, 0) : plan.make.reduce((n, m) => n + m.qty, 0)} />
                </div>
              </div>

              <div className="grid items-start gap-6 xl:grid-cols-2">
                <div className="grid gap-3">
                  <h3 className="flex items-center gap-2 font-display text-xl font-semibold">
                    {s("demo.inbox")}
                    <span className="rounded-full bg-raised px-2 text-sm font-semibold tabular-nums">{inbox.length}</span>
                  </h3>
                  {inbox.length === 0 ? (
                    <EmptyState icon="inbox" title={s("demo.inbox_empty")} why={s("demo.inbox_empty_hint")} />
                  ) : (
                    <ul className="max-h-[28rem] divide-y divide-hairline overflow-y-auto rounded-card border border-hairline bg-surface shadow-raised">
                      {inbox.map((m) => {
                        const name = m.customers?.display_name ?? "?";
                        return (
                          <li key={m.id} className={`flex gap-3 p-3 ${fresh(m.id)}`}>
                            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-raised font-semibold">{initials(name)}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <p className="font-semibold">{name}</p>
                                {m.status === "needs_review" || m.status === "ai_paused" || !m.label || !LABELS.has(m.label)
                                  ? <StatusChip kind="message" value={m.status as "needs_review"} lang={lang} />
                                  : <StatusChip kind="label" value={m.label as Label} lang={lang} />}
                                {(m.channel === "simulator" || m.channel === "telegram") && ( // every Telegram row here came from the demo phone
                                  <span className="rounded-full border border-hairline px-2 text-sm text-muted">{s("demo.simulated")}</span>
                                )}
                                <span className="ml-auto text-sm text-muted tabular-nums">{time(m.sent_at)}</span>
                              </div>
                              <p className="mt-1 truncate text-muted">{m.text}</p>
                              {(m.status === "needs_review" || m.status === "ai_paused") && (
                                <p className="mt-1 text-sm font-medium text-look">{s(reasonKey(m.status, m.ai_json?.reason ?? ""))}</p>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="grid gap-1 justify-items-start">
                    <Button variant="secondary" onClick={paste} disabled={disabled} loading={busy === "paste"}>
                      <Icon name="copy" className="size-4" />
                      {s("demo.paste")}
                    </Button>
                    <p className="text-sm text-muted">{s("demo.paste_hint")}</p>
                  </div>
                </div>

                <div className="grid gap-3">
                  <h3 className="flex items-center gap-2 font-display text-xl font-semibold">
                    {s("demo.waiting")}
                    <span className="rounded-full bg-raised px-2 text-sm font-semibold tabular-nums">{drafts.filter((d) => !approved.has(d.draft.id)).length}</span>
                  </h3>
                  {drafts.length === 0 && <p className="rounded-card border border-dashed border-hairline-2 p-4 text-muted">{s("demo.no_drafts")}</p>}
                  {drafts.map(({ draft, asked }) => (
                    <article key={draft.id} className={`grid gap-3 rounded-card border border-hairline bg-surface p-4 shadow-raised ${fresh(draft.id)}`}>
                      {asked && (
                        <p className="max-w-[92%] rounded-card rounded-bl-sm bg-raised px-4 py-3">{asked.text}</p>
                      )}
                      <div className="grid gap-1">
                        <p className="text-sm font-semibold text-wait">{s("demo.draft_reply")}</p>
                        {editing?.id === draft.id ? (
                          <textarea aria-label={s("demo.draft_reply")} value={editing.text} rows={5} maxLength={1000}
                            onChange={(e) => setEditing({ id: draft.id, text: e.target.value })}
                            className="rounded-card border border-primary/50 bg-canvas px-4 py-3 text-base text-text" />
                        ) : (
                          <p className="whitespace-pre-line rounded-card border border-primary/30 bg-primary-soft px-4 py-3">{draft.text}</p>
                        )}
                        <p className="text-sm text-muted">{s("demo.draft_note")}</p>
                      </div>
                      {approved.has(draft.id) ? (
                        <p role="status" className="flex items-center gap-2 font-semibold text-ok">
                          <Icon name="check" className="size-5" />{s("demo.approved")}
                        </p>
                      ) : editing?.id === draft.id ? (
                        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                          <Button disabled={!editing.text.trim()} onClick={() => {
                            setEdited((m) => new Map(m).set(draft.id, editing.text.trim()));
                            setEditing(undefined);
                          }}>
                            <Icon name="check" className="size-5" />{s("demo.save")}
                          </Button>
                          <Button variant="quiet" onClick={() => setEditing(undefined)}>{s("demo.cancel")}</Button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <Button className="col-span-2" onClick={() => setApproved((a) => new Map(a).set(draft.id, draft.text ?? ""))}>
                            <Icon name="check" className="size-5" />{s("demo.approve_send")}
                          </Button>
                          <Button variant="secondary" onClick={() => setEditing({ id: draft.id, text: draft.text ?? "" })}>
                            {s("demo.edit")}
                          </Button>
                          <Button variant="quiet" onClick={() => setDiscarded((d) => new Set(d).add(draft.id))}>
                            <Icon name="x" className="size-5" />{s("demo.discard")}
                          </Button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>

              <div className="grid gap-3">
                <h3 className="flex items-center gap-2 font-display text-xl font-semibold">
                  <Icon name="money" className="size-5" />{s("demo.slip_title")}
                </h3>
                <p className="text-sm text-muted">{s("demo.slip_hint")}</p>
                <div className="flex flex-wrap gap-2">
                  {(["matched", "mismatch", "duplicate"] as const).map((k) => (
                    <Button key={k} variant="secondary" disabled={disabled} loading={busy === "slip"} onClick={() => sendSlip(k)}>
                      {s(`demo.slip_${k}`)}
                    </Button>
                  ))}
                </div>
                {slip && (
                  <p role="status" className="flex flex-wrap items-center gap-2 rounded-card border border-hairline bg-surface p-3">
                    <span className="font-semibold">{slip.customer}</span>
                    <span>{slipResult(slip, s)}</span>
                  </p>
                )}
              </div>
            </>
          )}
          <p className="text-sm text-muted">{s("demo.private")}</p>
        </section>
      </main>
    </div>
  );
}
