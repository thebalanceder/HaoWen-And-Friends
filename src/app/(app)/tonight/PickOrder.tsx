"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { t, type Lang, type StringKey } from "@/lib/strings";
import type { FixResult } from "../orders/fix";
import { FixNote } from "../orders/FixNote";
import { pickOrderAction } from "./actions";

export type PickChoice = { id: string; summary: string; meta: string };

/** One tap = this order. Each candidate is a full-width choice row. */
export function PickOrder({ messageId, choices, lang, legend = "tonight.which_order", button = "tonight.this_order" }: {
  messageId: string; choices: PickChoice[]; lang: Lang; legend?: StringKey; button?: StringKey;
}) {
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<FixResult | null>(null);

  const pick = (orderId: string) => {
    setPicked(orderId);
    start(async () => setResult(await pickOrderAction(messageId, orderId)));
  };

  return (
    <fieldset className="grid gap-2" disabled={pending}>
      <legend className="mb-2 text-sm font-semibold">{t(lang, legend)}</legend>
      {choices.map((c) => {
        const busy = pending && picked === c.id;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => pick(c.id)}
            aria-busy={busy || undefined}
            className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-control border border-hairline bg-canvas px-4 py-3 text-left transition-colors duration-[120ms] hover:border-text hover:bg-raised disabled:cursor-not-allowed disabled:opacity-45 aria-busy:opacity-100"
          >
            <span className="grid min-w-0 gap-0.5">
              <span className="font-semibold break-words">{c.summary}</span>
              <span className="text-sm text-muted tabular-nums">{c.meta}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-sm font-semibold">
              {busy ? (
                <span aria-hidden className="size-4 animate-spin rounded-full motion-reduce:animate-none border-2 border-current border-r-transparent" />
              ) : (
                <Icon name="check" className="size-4" />
              )}
              {t(lang, button)}
            </span>
          </button>
        );
      })}
      <FixNote result={result} lang={lang} />
    </fieldset>
  );
}
