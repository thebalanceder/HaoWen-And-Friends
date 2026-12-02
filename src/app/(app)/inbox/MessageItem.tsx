"use client";

import { useId, useState, useTransition } from "react";
import { Bubble } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { LabelChip } from "@/components/LabelChip";
import { StatusChip } from "@/components/StatusChip";
import { Label } from "@/lib/schemas";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { relabelMessage } from "./actions";
import type { InboxMessage } from "./inbox";

const LABELS = Label.options;
// statuses worth a chip next to the label; processed is the quiet default
const FLAGGED = new Set(["needs_review", "ai_paused", "new", "failed"]);

/** One incoming message: as written, its channel and time, and its label. Tap the label to pick another. */
export function MessageItem({ m, lang, time }: { m: InboxMessage; lang: Lang; time: string }) {
  const s = (k: StringKey) => t(lang, k);
  const choicesId = useId();
  const [label, setLabel] = useState(m.label);
  const [mine, setMine] = useState(m.labelBy === "seller");
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const choose = (next: Label) => {
    setOpen(false);
    if (next === label) return;
    const before = { label, mine };
    setLabel(next); // optimistic; rolled back if the server says no
    setMine(true);
    setFailed(false);
    start(async () => {
      if (!(await relabelMessage(m.id, next))) {
        setLabel(before.label);
        setMine(before.mine);
        setFailed(true);
      }
    });
  };

  return (
    <li className="grid gap-2 py-4 first:pt-0 last:pb-0">
      <Bubble>
        {m.text ?? (
          <span className="inline-flex items-center gap-2 text-muted">
            <Icon name="eye" className="size-4" />
            {s("inbox.image")}
          </span>
        )}
      </Bubble>
      <p className="flex flex-wrap gap-x-3 text-sm text-muted">
        <span className={m.channel === "simulator" ? "text-look" : undefined}>{s(`channel.${m.channel}`)}</span>
        <time dateTime={m.sentAt} className="tabular-nums">{time}</time>
        {mine ? <span>{s("inbox.label_by_you")}</span> : null}
      </p>
      <div className="flex flex-wrap items-center gap-2" aria-busy={pending || undefined}>
        {label ? (
          <LabelChip
            label={label}
            lang={lang}
            selected
            aria-expanded={open}
            aria-controls={choicesId}
            aria-label={`${s("inbox.change_label")}: ${s(`label.${label}`)}`}
            onClick={() => setOpen((o) => !o)}
          />
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={choicesId}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-dashed border-hairline px-3 text-sm font-semibold text-muted transition-colors duration-[120ms] hover:bg-raised hover:text-text"
          >
            <Icon name="dots" className="size-4" />
            {s("inbox.no_label")}
          </button>
        )}
        {FLAGGED.has(m.status) ? <StatusChip kind="message" value={m.status} lang={lang} /> : null}
      </div>
      {open ? (
        <div id={choicesId} role="group" aria-label={s("inbox.change_label")} className="flex flex-wrap gap-2">
          {LABELS.filter((l) => l !== label).map((l) => (
            <LabelChip key={l} label={l} lang={lang} onClick={() => choose(l)} />
          ))}
        </div>
      ) : null}
      {failed ? <p role="alert" className="text-sm text-bad">{s("paste.error")}</p> : null}
    </li>
  );
}
