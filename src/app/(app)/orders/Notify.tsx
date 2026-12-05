"use client";

import { useId, useState, useTransition, type MouseEvent } from "react";
import { Button, buttonClass } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { waLink } from "@/lib/replies";
import { t, type Lang, type StringKey } from "@/lib/strings";
import type { NoticeChannel } from "@/lib/track";
import { notifyAction } from "./actions";

// Orders whose status the seller just changed. A cancelled / collected order moves to another list on the refresh,
// so its card (and any React state) is new: this module-level set survives that and opens the panel there.
const justChanged = new Set<string>();
export const markChanged = (orderId: string) => justChanged.add(orderId);

/** "Notify customer": an editable status notice, sent the customer's way. Nothing goes out without the seller's tap. */
export function Notify({ orderId, channel, phone, text: drafted, customerLink, emailReady, lang }: {
  orderId: string; channel: NoticeChannel; phone: string | null; text: string; customerLink: string; emailReady: boolean; lang: Lang;
}) {
  const s = (k: StringKey) => t(lang, k);
  const editId = useId();
  const [open, setOpen] = useState(() => justChanged.delete(orderId));
  const [text, setText] = useState(drafted);
  const [note, setNote] = useState<StringKey | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <Button variant="quiet" onClick={() => setOpen(true)}>
        <Icon name="arrow" className="size-4" />
        {s("notify.open")}
      </Button>
    );

  const body = text.trim();
  const copy = () => navigator.clipboard?.writeText(body).catch(() => {});
  const send = () => start(async () => {
    const r = await notifyAction(orderId, body);
    setNote(r.ok ? "notify.sent" : r.error === "email_off" ? "notify.email_off" : "notify.failed");
  });
  const wa = (e: MouseEvent) => {
    if (!body) return e.preventDefault();
    copy(); // inside the tap; the wa.me link opens as the tap's default
    setNote("notify.copied");
  };
  // no phone on file: wa.me without a number lets the seller pick the chat
  const waHref = waLink(phone, body) ?? `https://wa.me/?text=${encodeURIComponent(body)}`;
  const emailOff = channel === "email" && !emailReady;

  return (
    <div className="grid gap-2 rounded-control border border-hairline bg-canvas p-3">
      <p className="text-sm font-semibold">{s("notify.title")}</p>
      <label htmlFor={editId} className="sr-only">{s("notify.edit")}</label>
      <textarea
        id={editId}
        value={text}
        onChange={(e) => { setText(e.target.value); setNote(null); }}
        rows={4}
        className="w-full min-w-0 rounded-control border border-hairline bg-surface px-3 py-2 text-base leading-normal break-words focus:border-text focus:outline-none"
      />
      {emailOff || channel === "none" ? (
        <p className="flex items-start gap-2 text-sm text-look">
          <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
          <span className="text-text">{s(emailOff ? "notify.email_off" : "notify.no_channel")}</span>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {channel === "whatsapp" ? (
          <a href={waHref} target="_blank" rel="noopener noreferrer" onClick={wa} className={buttonClass("primary")}>
            <Icon name="copy" className="size-4" />
            {s("notify.whatsapp")}
          </a>
        ) : channel === "telegram" || (channel === "email" && emailReady) ? (
          <Button onClick={send} loading={pending} disabled={pending || !body || note === "notify.sent"}>
            <Icon name="check" className="size-4" />
            {s(channel === "telegram" ? "notify.telegram" : "notify.email")}
          </Button>
        ) : (
          <Button onClick={() => { copy(); setNote("notify.copied"); }} disabled={!body}>
            <Icon name="copy" className="size-4" />
            {s("notify.copy")}
          </Button>
        )}
        <Button variant="quiet" onClick={() => setOpen(false)} disabled={pending}>
          {s("notify.skip")}
        </Button>
      </div>
      <p aria-live="polite" className={`text-sm ${note === "notify.failed" ? "text-bad" : ""}`}>{note ? s(note) : ""}</p>
      <a href={customerLink} target="_blank" rel="noopener noreferrer" className="text-sm break-all text-muted underline underline-offset-4">
        {s("notify.link")}
      </a>
    </div>
  );
}
