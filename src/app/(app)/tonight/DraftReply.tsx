"use client";

import { useId, useState, useTransition, type MouseEvent } from "react";
import { Button, buttonClass } from "@/components/Button";
import { Bubble } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { waLink } from "@/lib/replies";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { approveDraftAction, discardDraftAction, type ReplyActionResult } from "./actions";

/** One draft: Approve (copy + open WhatsApp to this customer), Edit, Discard. Nothing is sent without this tap. */
export function DraftReply({ id, text: drafted, phone, simulated, lang }: {
  id: string; text: string; phone: string | null; simulated: boolean; lang: Lang;
}) {
  const s = (k: StringKey) => t(lang, k);
  const editId = useId();
  const [text, setText] = useState(drafted);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [doing, setDoing] = useState<"approve" | "discard" | null>(null);
  const [result, setResult] = useState<ReplyActionResult | null>(null);

  // the simulator has no WhatsApp: its reply shows on the demo phone
  const wa = simulated ? null : waLink(phone, text.trim());
  const settled = result?.ok ? doing : null;

  const approve = (e: MouseEvent) => {
    if (!text.trim()) {
      e.preventDefault();
      setResult({ ok: false, error: "empty" });
      return;
    }
    // copy inside the tap (browsers only allow it there); the wa.me link opens on its own as the tap's default
    navigator.clipboard?.writeText(text.trim()).catch(() => {});
    setDoing("approve");
    start(async () => setResult(await approveDraftAction(id, text)));
  };
  const discard = () => {
    setDoing("discard");
    start(async () => setResult(await discardDraftAction(id)));
  };

  if (settled) {
    const note: StringKey = settled === "discard" ? "reply.discarded"
      : simulated ? "reply.simulated" : wa ? "reply.copied" : "reply.no_phone";
    return (
      <>
        {settled === "approve" ? <Bubble draft>{text.trim()}</Bubble> : null}
        <p role="status" className="flex items-start gap-2 text-sm">
          <Icon name={settled === "approve" ? "check" : "x"} className={`mt-0.5 size-4 shrink-0 ${settled === "approve" ? "text-ok" : "text-muted"}`} />
          <span>
            {settled === "approve" ? <b>{t(lang, "message.sent")}. </b> : null}
            {s(note)}
          </span>
        </p>
      </>
    );
  }

  const busy = (what: "approve" | "discard") => pending && doing === what;
  const error = result && !result.ok ? result.error : null;

  return (
    <>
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
        </div>
      ) : (
        <Bubble draft><span className="whitespace-pre-line break-words">{text}</span></Bubble>
      )}

      <div className="grid grid-cols-2 gap-2 [&>:first-child]:col-span-2">
        {wa ? (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            onClick={approve}
            aria-disabled={pending || undefined}
            aria-busy={busy("approve") || undefined}
            className={`${buttonClass("primary", true)} ${pending ? "pointer-events-none opacity-45" : ""}`}
          >
            <Icon name="check" className="size-4" />
            {s("action.approve")}
          </a>
        ) : (
          <Button block onClick={approve} loading={busy("approve")} disabled={pending}>
            <Icon name={simulated ? "check" : "copy"} className="size-4" />
            {s("action.approve")}
          </Button>
        )}
        <Button variant="secondary" onClick={() => setEditing((v) => !v)} disabled={pending} aria-expanded={editing}>
          <Icon name="pen" className="size-4" />
          {editing ? s("reply.done_edit") : s("action.edit")}
        </Button>
        <Button variant="quiet" onClick={discard} loading={busy("discard")} disabled={pending}>
          <Icon name="x" className="size-4" />
          {s("action.discard")}
        </Button>
      </div>

      {error ? (
        <p role="status" className={`flex items-start gap-2 text-sm ${error === "failed" ? "text-bad" : "text-look"}`}>
          <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
          <span className="text-text">{s(error === "failed" ? "fix.failed" : `reply.${error}`)}</span>
        </p>
      ) : null}
    </>
  );
}
