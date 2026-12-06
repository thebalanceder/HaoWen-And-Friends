"use client";

import { useId, useState, useTransition, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/Button";
import { Bubble, Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { waLink } from "@/lib/replies";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { approveDraftAction, discardDraftAction, type ReplyActionResult } from "./actions";

/** One draft card: Approve (Telegram: send through the bot; else copy + open WhatsApp), Edit, Discard. Nothing is sent without this tap.
 *  `head` is the customer and the message it answers. With focus in the card, A / E / D press the three buttons. */
export function DraftReply({ id, text: drafted, phone, simulated, telegram, lang, head }: {
  id: string; text: string; phone: string | null; simulated: boolean; telegram: boolean; lang: Lang; head?: ReactNode;
}) {
  const s = (k: StringKey) => t(lang, k);
  const editId = useId();
  const [text, setText] = useState(drafted);
  const [editing, setEditing] = useState(false);
  const [before, setBefore] = useState(drafted); // the text when Edit opened, for Cancel
  const [pending, start] = useTransition();
  const [doing, setDoing] = useState<"approve" | "discard" | null>(null);
  const [result, setResult] = useState<ReplyActionResult | null>(null);

  // the simulator has no WhatsApp: its reply shows on the demo phone; Telegram replies go through the bot
  const wa = simulated || telegram ? null : waLink(phone, text.trim());
  const settled = result?.ok ? doing : null;

  const approve = (e: MouseEvent) => {
    if (!text.trim()) {
      e.preventDefault();
      setResult({ ok: false, error: "empty" });
      return;
    }
    // copy inside the tap (browsers only allow it there); the wa.me link opens on its own as the tap's default
    if (!telegram) navigator.clipboard?.writeText(text.trim()).catch(() => {});
    setDoing("approve");
    start(async () => setResult(await approveDraftAction(id, text)));
  };
  const discard = () => {
    setDoing("discard");
    start(async () => setResult(await discardDraftAction(id)));
  };

  if (settled) {
    const note: StringKey = settled === "discard" ? "reply.discarded"
      : simulated ? "reply.simulated" : telegram ? "reply.telegram_sent" : wa ? "reply.copied" : "reply.no_phone";
    return (
      <Card>
        {head}
        {settled === "approve" ? <Bubble draft>{text.trim()}</Bubble> : null}
        <p role="status" className="flex items-start gap-2 text-sm">
          <Icon name={settled === "approve" ? "check" : "x"} className={`mt-0.5 size-4 shrink-0 ${settled === "approve" ? "text-ok" : "text-muted"}`} />
          <span>
            {settled === "approve" ? <b>{t(lang, "message.sent")}. </b> : null}
            {s(note)}
          </span>
        </p>
      </Card>
    );
  }

  const busy = (what: "approve" | "discard") => pending && doing === what;
  const error = result && !result.ok ? result.error : null;

  const keys = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLTextAreaElement || pending) return;
    const k = e.key.toUpperCase();
    const target = k.length === 1 && "AED".includes(k) && e.currentTarget.querySelector<HTMLElement>(`[aria-keyshortcuts="${k}"]`);
    if (!target) return;
    e.preventDefault();
    target.click();
  };

  return (
    <Card role="group" tabIndex={0} onKeyDown={keys} aria-label={s("u3.keys")} className="focus-visible:outline-offset-4">
      {head}
      <p className="flex items-center gap-1.5 text-sm font-semibold text-wait">
        <Icon name="pen" className="size-4" />
        {s("u3.draft_label")}
      </p>
      {editing ? (
        <div className="grid gap-1">
          <label htmlFor={editId} className="text-sm font-semibold">{s("reply.edit_label")}</label>
          <textarea
            id={editId}
            value={text}
            onChange={(e) => { setText(e.target.value); setResult(null); }}
            rows={Math.min(10, Math.max(3, text.split("\n").length + 1))}
            className="w-full rounded-control border border-hairline bg-canvas px-4 py-3 text-base leading-normal focus:border-text focus:outline-none"
          />
          <Button variant="quiet" className="justify-self-start" onClick={() => { setText(before); setEditing(false); setResult(null); }}>
            {s("action.cancel")}
          </Button>
        </div>
      ) : (
        <p className="rounded-control border border-primary/25 bg-primary-soft px-4 py-3 whitespace-pre-line break-words">{text}</p>
      )}

      <div className="grid grid-cols-2 gap-2 [&>:first-child]:col-span-2 sm:flex sm:flex-wrap sm:items-center">
        {wa ? (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            onClick={approve}
            aria-disabled={pending || undefined}
            aria-busy={busy("approve") || undefined}
            aria-keyshortcuts="A"
            className={`${buttonClass("primary", true)} sm:w-auto ${pending ? "pointer-events-none opacity-45" : ""}`}
          >
            <Icon name="check" className="size-4" />
            {s("u3.approve_send")}
            <Kbd k="A" />
          </a>
        ) : (
          <Button block className="sm:w-auto" onClick={approve} loading={busy("approve")} disabled={pending} aria-keyshortcuts="A">
            <Icon name={simulated || telegram ? "check" : "copy"} className="size-4" />
            {s("u3.approve_send")}
            <Kbd k="A" />
          </Button>
        )}
        <Button variant="secondary" onClick={() => { if (!editing) setBefore(text); setEditing(!editing); }} disabled={pending} aria-expanded={editing} aria-keyshortcuts="E">
          <Icon name="pen" className="size-4" />
          {editing ? s("reply.done_edit") : s("action.edit")}
          <Kbd k="E" />
        </Button>
        <Button variant="quiet" className="sm:ml-auto" onClick={discard} loading={busy("discard")} disabled={pending} aria-keyshortcuts="D">
          <Icon name="x" className="size-4" />
          {s("action.discard")}
          <Kbd k="D" />
        </Button>
      </div>

      {error ? (
        <p role="status" className={`flex items-start gap-2 text-sm ${error === "failed" ? "text-bad" : "text-look"}`}>
          <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
          <span className="text-text">{s(error === "failed" ? "fix.failed" : `reply.${error}`)}</span>
        </p>
      ) : null}
    </Card>
  );
}

/** Keyboard hint, desktop only (phones have no keys). */
function Kbd({ k }: { k: string }) {
  return (
    <kbd aria-hidden className="hidden min-w-6 rounded-md border border-current/30 px-1.5 py-0.5 text-center font-sans text-sm font-medium text-current opacity-75 lg:inline-block">
      {k}
    </kbd>
  );
}
