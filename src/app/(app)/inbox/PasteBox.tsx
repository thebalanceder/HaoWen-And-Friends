"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { splitPaste } from "@/lib/paste";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { pasteMessages, type PasteResult } from "./actions";

const field =
  // field edges use muted, not hairline: form controls need 3:1 against the card (WCAG 1.4.11)
  "w-full rounded-control border border-muted bg-canvas px-3 text-text placeholder:text-muted " +
  "transition-[border-color] duration-[120ms] hover:border-text focus-visible:border-focus";

/** Paste WhatsApp messages. Lines without a sender name ask "From who?" (pick a customer or type a new one). */
export function PasteBox({ lang, names }: { lang: Lang; names: string[] }) {
  const s = (k: StringKey) => t(lang, k);
  const router = useRouter();
  const ids = { text: useId(), who: useId(), hint: useId() };
  const [text, setText] = useState("");
  const [who, setWho] = useState("");
  const [result, setResult] = useState<PasteResult | null>(null);
  const [pending, start] = useTransition();

  const parts = useMemo(() => splitPaste(text), [text]);
  const needsWho = parts.some((p) => !p.sender);
  const typed = who.trim();
  const known = names.some((n) => n.toLowerCase() === typed.toLowerCase());
  const matches = names.filter((n) => n.toLowerCase().includes(typed.toLowerCase())).slice(0, 4);
  const ready = parts.length > 0 && (!needsWho || typed.length > 0);

  const submit = () =>
    start(async () => {
      const r = await pasteMessages(text, needsWho ? typed : undefined);
      setResult(r);
      if (r.ok) {
        setText("");
        setWho("");
        router.refresh();
      }
    });

  return (
    <Card>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !pending) submit();
        }}
      >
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

        <p role="status" className="text-sm empty:hidden">
          {result ? message(result, s) : ""}
        </p>
      </form>
    </Card>
  );
}

function message(r: PasteResult, s: (k: StringKey) => string): string {
  if (!r.ok) return s(r.error === "empty" ? "paste.empty" : r.error === "needs_sender" ? "paste.needs_sender" : "paste.error");
  const parts = [`${r.added} ${s("paste.added")}.`];
  if (r.failed) parts.push(`${r.failed} ${s("paste.not_read")}`);
  // #123: a paused message is saved but unread; out of credit is said plainly, not as "try again"
  if (r.noCredit) parts.push(`${r.noCredit} ${s("paste.no_credit")}`);
  if (r.paused - r.noCredit > 0) parts.push(`${r.paused - r.noCredit} ${s("paste.paused")}`);
  return parts.join(" ");
}
