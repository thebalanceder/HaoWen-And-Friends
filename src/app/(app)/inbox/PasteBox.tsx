"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { splitPaste } from "@/lib/paste";
import { t, type Lang, type StringKey } from "@/lib/strings";
import type { CsvImportResult } from "@/app/api/import/csv/route";
import type { ChatImportResult } from "@/app/api/import/chat/route";
import { pasteMessages, type PasteResult } from "./actions";

const field =
  // field edges use muted, not hairline: form controls need 3:1 against the card (WCAG 1.4.11)
  "w-full rounded-control border border-muted bg-canvas px-3 text-text placeholder:text-muted " +
  "transition-[border-color] duration-[120ms] hover:border-text focus-visible:border-focus";

/** Paste WhatsApp messages. Lines without a sender name ask "From who?" (pick a customer or type a new one).
 *  A failed save keeps the text and offers Retry; a clean paste calls `onDone` (closes the sheet). */
export function PasteBox({ lang, names, onDone }: { lang: Lang; names: string[]; onDone?: () => void }) {
  const s = (k: StringKey) => t(lang, k);
  const router = useRouter();
  const ids = { text: useId(), who: useId(), hint: useId(), csv: useId(), csvHint: useId() };
  const [text, setText] = useState("");
  const [who, setWho] = useState("");
  const [result, setResult] = useState<PasteResult | null>(null);
  const [pending, start] = useTransition();
  const [csvNote, setCsvNote] = useState("");
  // a chat export with several names: which one is the seller (her own lines are left out)
  const [pick, setPick] = useState<{ file: File; senders: string[] } | null>(null);

  // One file input: Google Form CSV, a chat screenshot, or a WhatsApp chat export (.txt/.zip). Imported on the server;
  // the result shows in the same status line.
  const upload = (file: File, me?: string) =>
    start(async () => {
      setResult(null);
      setPick(null);
      const csv = /\.csv$/i.test(file.name) || file.type === "text/csv";
      let r: CsvImportResult | ChatImportResult;
      try {
        if (file.size > 3_000_000) r = { ok: false, error: "too_big" };
        else {
          const body = csv ? { csv: await file.text() }
            : file.type.startsWith("image/") ? { kind: "screenshot", file: await dataUrl(file) }
            : { kind: "export", file: await dataUrl(file), me };
          const res = await fetch(csv ? "/api/import/csv" : "/api/import/chat", {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
          });
          r = await res.json();
        }
      } catch (e) {
        console.error("upload: request failed", e);
        r = { ok: false, error: "save_failed" };
      }
      if (!r.ok && r.error === "pick_seller") {
        setPick({ file, senders: r.senders });
        setCsvNote(s("upload.pick_me"));
        return;
      }
      if (r.ok) router.refresh();
      setCsvNote(!r.ok ? s(r.error === "empty" ? (csv ? "csv.empty" : "upload.empty") : r.error === "too_many_rows" ? "csv.too_many"
        : r.error === "too_big" ? "upload.too_big" : r.error === "bad_file" ? "upload.bad_file" : "paste.error")
        : [message(r, s), r.skipped ? `${r.skipped} ${s("csv.skipped")}` : ""].filter(Boolean).join(" "));
    });

  const parts = useMemo(() => splitPaste(text), [text]);
  const needsWho = parts.some((p) => !p.sender);
  const typed = who.trim();
  const known = names.some((n) => n.toLowerCase() === typed.toLowerCase());
  const matches = names.filter((n) => n.toLowerCase().includes(typed.toLowerCase())).slice(0, 4);
  const ready = parts.length > 0 && (!needsWho || typed.length > 0);

  const submit = () =>
    start(async () => {
      let r: PasteResult;
      try {
        r = await pasteMessages(text, needsWho ? typed : undefined);
      } catch (e) {
        // the request itself failed (offline, server down): same as a failed save, the text stays
        console.error("paste: request failed", e);
        r = { ok: false, error: "save_failed" };
      }
      if (r.ok) {
        setText("");
        setWho("");
        router.refresh();
        if (!r.failed && !r.paused && onDone) {
          setResult(null);
          onDone();
          return;
        }
      }
      setResult(r);
    });
  const failed = result?.ok === false && result.error === "save_failed";

  return (
    <form
      className="grid gap-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !pending) submit();
      }}
      >
      {failed ? (
        <div role="alert" className="grid gap-2 rounded-control border border-bad/45 bg-alert-soft p-3">
          <p className="flex items-center gap-2 font-semibold text-bad">
            <Icon name="warn" className="size-5 shrink-0" />
            {s("paste.failed")}
          </p>
          <p className="text-sm text-text-2">{s("paste.failed_kept")}</p>
          <div>
            <Button variant="secondary" loading={pending} onClick={submit}>{s("action.retry")}</Button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-1">
        <label htmlFor={ids.text} className="font-semibold">{s("paste.label")}</label>
        <p id={ids.hint} className="text-sm text-muted">{s("paste.hint")}</p>
      </div>
      <textarea
        id={ids.text}
        aria-describedby={ids.hint}
        rows={5}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResult(null);
          setCsvNote("");
        }}
        className={`${field} min-h-32 resize-y py-2`}
      />

      {parts.length > 0 ? (
        <p className="text-sm text-muted tabular-nums">
          {parts.length} {s("paste.found")}
        </p>
      ) : null}

      {needsWho ? (
        <div className="grid gap-2">
          <label htmlFor={ids.who} className="font-semibold">{s("paste.from_who")}</label>
          <p className="text-sm text-muted">{s("paste.from_who_hint")}</p>
          <input
            id={ids.who}
            value={who}
            autoComplete="off"
            onChange={(e) => setWho(e.target.value)}
            className={`${field} min-h-11`}
          />
          {matches.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {matches.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={n.toLowerCase() === typed.toLowerCase()}
                  onClick={() => setWho(n)}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-hairline bg-surface px-4 font-semibold transition-colors duration-[120ms] hover:bg-raised aria-pressed:border-text aria-pressed:bg-raised"
                >
                  {n}
                </button>
              ))}
            </div>
          ) : null}
          {typed && !known ? (
            <p className="text-sm text-muted">
              {s("paste.new_customer")} <span className="font-semibold text-text">{typed}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      <Button type="submit" block loading={pending} loadingText={s("paste.reading")} disabled={!ready}>
        {s("action.paste")}
      </Button>

      <div className="grid gap-1 border-t border-hairline pt-3">
        <label htmlFor={ids.csv} className="font-semibold">{s("upload.label")}</label>
        <p id={ids.csvHint} className="text-sm text-muted">{s("upload.hint")}</p>
        <input
          id={ids.csv}
          type="file"
          accept=".csv,text/csv,image/png,image/jpeg,image/webp,.txt,text/plain,.zip,application/zip"
          aria-describedby={ids.csvHint}
          disabled={pending}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ""; // the same file can be picked again
            if (f) upload(f);
          }}
          className="peer sr-only"
        />
        <label htmlFor={ids.csv} className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-control border border-muted bg-surface px-4 text-sm font-semibold text-text peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:cursor-default peer-disabled:opacity-45">
          {s("upload.choose")}
        </label>
        {pick ? (
          <div className="flex flex-wrap gap-2 pt-2">
            {pick.senders.map((n) => (
              <button
                key={n}
                type="button"
                disabled={pending}
                onClick={() => upload(pick.file, n)}
                className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-hairline bg-surface px-4 font-semibold transition-colors duration-[120ms] hover:bg-raised"
              >
                {n}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <p role="status" className="text-sm empty:hidden">
        {result && !failed ? message(result, s) : csvNote}
      </p>
    </form>
  );
}

const dataUrl = (file: File) =>
  new Promise<string>((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });

function message(r: PasteResult, s: (k: StringKey) => string): string {
  if (!r.ok) return s(r.error === "empty" ? "paste.empty" : r.error === "needs_sender" ? "paste.needs_sender" : "paste.error");
  const parts = [`${r.added} ${s("paste.added")}.`];
  if (r.failed) parts.push(`${r.failed} ${s("paste.not_read")}`);
  // #123: a paused message is saved but unread; out of credit is said plainly, not as "try again"
  if (r.noCredit) parts.push(`${r.noCredit} ${s("paste.no_credit")}`);
  if (r.paused - r.noCredit > 0) parts.push(`${r.paused - r.noCredit} ${s("paste.paused")}`);
  return parts.join(" ");
}
