"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { t, type Lang, type StringKey } from "@/lib/strings";
import type { MatchResult } from "@/lib/payments";

// shortcut: no client-side downscaling; a 3 MB photo is ~4 MB as base64, under Vercel's 4.5 MB body cap. Resize if sellers hit it.
const MAX_BYTES = 3 * 1024 * 1024;
const rm = (n: number | null) => (n === null ? "" : `RM${n.toFixed(2)}`);

const readDataUrl = (file: File) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(file);
  });

/** #191: upload a customer's transfer slip; /api/slips reads it and matches it to her open order. */
export function SlipUpload({ lang, shopId, customerId }: { lang: Lang; shopId: string; customerId: string }) {
  const s = (k: StringKey) => t(lang, k);
  const router = useRouter();
  const ids = { file: useId(), hint: useId(), amount: useId() };
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  const upload = (file: File) =>
    start(async () => {
      if (!file.type.startsWith("image/")) return setNote(s("slip.not_image"));
      if (file.size > MAX_BYTES) return setNote(s("slip.too_big"));
      const typed = Number(amount);
      try {
        const res = await fetch("/api/slips", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shopId, customerId, image: await readDataUrl(file),
            // a typed amount skips the AI read (the route's fallback for an unreadable slip)
            ...(amount.trim() && typed >= 0 ? { amount: typed } : {}),
          }),
        });
        const r = await res.json();
        if (!res.ok) return setNote(r.error ?? s("paste.error"));
        setNote(result(r as MatchResult, s) + (r.drafted ? ` ${s("slip.drafted")}` : ""));
        router.refresh();
      } catch (e) {
        console.error("slip: request failed", e);
        setNote(s("paste.error"));
      }
    });

  return (
    <div className="grid gap-2">
      <label htmlFor={ids.file} className="font-semibold">{s("slip.label")}</label>
      <p id={ids.hint} className="text-sm text-muted">{s("slip.hint")}</p>
      <input
        id={ids.file}
        type="file"
        accept="image/*"
        aria-describedby={ids.hint}
        disabled={pending}
        aria-busy={pending}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ""; // the same file can be picked again
          if (f) upload(f);
        }}
        className="peer sr-only"
      />
      <label htmlFor={ids.file} className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-control border border-muted bg-surface px-4 text-sm font-semibold text-text peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:cursor-default peer-disabled:opacity-45">
        {s("upload.choose")}
      </label>
      <label htmlFor={ids.amount} className="text-sm text-muted">{s("slip.amount")}</label>
      <input
        id={ids.amount}
        inputMode="decimal"
        type="number"
        min="0"
        step="0.01"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="min-h-11 w-40 rounded-control border border-muted bg-canvas px-3 text-text tabular-nums"
      />
      <p role="status" className="text-sm empty:hidden">{pending ? s("slip.reading") : note}</p>
    </div>
  );
}

export function result(r: MatchResult, s: (k: StringKey) => string): string {
  const head = s(`stats.${r.result}`);
  if (r.result === "matched") return `${head} · ${rm(r.amount)}. ${s("slip.marked_paid")}`;
  if (r.result === "mismatch") return `${head}: ${s("slip.slip")} ${rm(r.amount)}, ${s("slip.order")} ${rm(r.expected)}.`;
  return `${head}. ${s(r.result === "duplicate" ? "slip.duplicate_why" : "slip.unmatched_why")}`;
}
