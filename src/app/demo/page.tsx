"use client";
// P09 Try demo: a private copy of both seed shops per visitor, a fake phone on the left, Tonight + inbox on the right.
import { useCallback, useEffect, useState } from "react";
import type { PlanResult } from "@/lib/schemas";

type Shop = { id: string; name: string; business_type: string; expires_at: string };
type Msg = {
  id: string; direction: "in" | "out"; channel: string; text: string | null; label: string | null;
  status: string; sent_at: string; customers?: { display_name: string } | null;
};
type State = { shop: Shop; shops: Shop[]; date: string; plan: PlanResult; inbox: Msg[]; phone: Msg[]; messageCount: number };

const rm = (n: number) => `RM${n.toFixed(2)}`;

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, url.includes("/state")
    ? undefined
    : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json as T;
}

export default function DemoPage() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState<string>();
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState("Setting up your private demo…");
  const [error, setError] = useState<string>();
  const [text, setText] = useState("");

  const load = useCallback(async (id: string) => setState(await call<State>(`/api/demo/state?shop=${id}`)), []);
  const run = useCallback(async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }, []);
  // after start/reset the shop ids are new: stay on the shop with the same name
  const pick = useCallback((list: Shop[], name?: string) => {
    setShops(list);
    setShopId((list.find((s) => s.name === name) ?? list[0])?.id);
  }, []);

  useEffect(() => {
    run("Setting up your private demo…", async () => pick((await call<{ shops: Shop[] }>("/api/demo/start")).shops));
  }, [run, pick]);
  useEffect(() => {
    if (shopId) run("Loading…", () => load(shopId));
  }, [shopId, run, load]);

  const disabled = !!busy || !state;
  const send = () => shopId && text.trim() && run("Reading the message…", async () => {
    await call("/api/simulator", { shopId, text });
    setText("");
    await load(shopId);
  });
  const paste = () => shopId && run("Reading the sample chats…", async () => {
    await call("/api/demo/paste", { shopId });
    await load(shopId);
  });
  const reset = () => run("Resetting the demo…", async () =>
    pick((await call<{ shops: Shop[] }>("/api/demo/reset")).shops, state?.shop.name));

  const plan = state?.plan;
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 p-4 md:flex-row">
      {/* Fake phone: messages here are simulated, labelled and never counted */}
      <section aria-label="Simulated customer phone"
        className="flex h-[640px] w-full shrink-0 flex-col rounded-[2rem] border-8 border-neutral-800 bg-neutral-100 md:w-80">
        <header className="rounded-t-[1.4rem] bg-emerald-700 px-4 py-3 text-white">
          <p className="font-semibold">{state?.shop.name ?? "…"}</p>
          <p className="text-xs opacity-80">Simulated customer phone</p>
        </header>
        <ol className="flex flex-1 flex-col gap-2 overflow-y-auto p-3 text-sm">
          {state?.phone.length === 0 && (
            <li className="text-center text-neutral-500">Order as a customer, e.g. “nak 2 kotak seri muka esok”.</li>
          )}
          {state?.phone.map((m) => (
            <li key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 ${m.direction === "in" ? "self-end bg-emerald-100" : "self-start bg-white"}`}>
              <p>{m.text}</p>
              <p className="mt-1 text-[10px] uppercase text-neutral-500">
                simulated{m.direction === "out" && m.status === "draft" ? " · draft, not sent" : ""}
              </p>
            </li>
          ))}
        </ol>
        <form className="flex gap-2 p-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label className="sr-only" htmlFor="phone-input">Message</label>
          <input id="phone-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={disabled}
            className="min-w-0 flex-1 rounded-full border bg-white px-3 py-2" placeholder="Message" />
          <button className="rounded-full bg-emerald-700 px-4 text-white disabled:opacity-50" disabled={disabled || !text.trim()}>Send</button>
        </form>
      </section>

      <section className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm" htmlFor="shop">Shop</label>
          <select id="shop" className="rounded border px-2 py-1" value={shopId ?? ""} onChange={(e) => setShopId(e.target.value)} disabled={!!busy}>
            {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button onClick={paste} disabled={disabled} className="rounded bg-emerald-700 px-3 py-1 text-white disabled:opacity-50">Paste sample chats</button>
          <button onClick={reset} disabled={!!busy || !shops.length} className="rounded border px-3 py-1 disabled:opacity-50">Reset demo</button>
          <span role="status" className="text-sm text-neutral-600">{busy}</span>
        </div>
        {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <p className="text-xs text-neutral-500">Your private copy, deleted 24 hours after you start. Nothing here reaches a real customer.</p>

        {state && plan && (
          <article className="rounded-lg border p-4">
            <h2 className="text-lg font-semibold">Tonight · for {state.date}</h2>
            <p className="text-sm">Revenue {rm(plan.revenue)} · Cost {rm(plan.cost)} · Profit {rm(plan.profit)}</p>
            {plan.make.length > 0 && (
              <><h3 className="mt-3 font-medium">Make</h3>
                <ul className="text-sm">{plan.make.map((m) => <li key={m.item_id}>{m.qty} {m.unit} {m.name}</li>)}</ul></>
            )}
            {plan.shopping.length > 0 && (
              <><h3 className="mt-3 font-medium">Buy</h3>
                <ul className="text-sm">{plan.shopping.map((s) => <li key={s.ingredient_id}>{s.need} {s.buy_unit} {s.name} ({rm(s.cost)})</li>)}</ul></>
            )}
            {plan.stock.length > 0 && (
              <><h3 className="mt-3 font-medium">Stock</h3>
                <ul className="text-sm">{plan.stock.map((s) => <li key={s.item_id}>{s.name}: {s.reserved} reserved, {s.left} left{s.restock ? " · restock" : ""}</li>)}</ul></>
            )}
          </article>
        )}

        {state && (
          <article className="rounded-lg border p-4">
            <h2 className="text-lg font-semibold">
              Inbox <span className="text-sm font-normal text-neutral-500">({state.messageCount} messages; simulated ones not counted)</span>
            </h2>
            <ul className="mt-2 divide-y text-sm">
              {state.inbox.map((m) => (
                <li key={m.id} className="py-2">
                  <p>
                    <b>{m.customers?.display_name ?? "?"}</b>
                    {m.channel === "simulator" && <span className="ml-2 rounded bg-amber-100 px-1 text-xs">simulated</span>}
                    <span className="text-neutral-500"> · {m.label ?? "unlabelled"} · {m.status}</span>
                  </p>
                  <p className="text-neutral-700">{m.text}</p>
                </li>
              ))}
            </ul>
          </article>
        )}
      </section>
    </main>
  );
}
