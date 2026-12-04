"use client";

import { useId, useRef } from "react";
import { Button, type ButtonVariant } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { t, type Lang } from "@/lib/strings";
import { PasteBox } from "./PasteBox";

const SHEET = "paste-sheet";

/** Opens the one paste sheet on the page (header button, empty state). */
export function PasteTrigger({ label, variant = "secondary" }: { label: string; variant?: ButtonVariant }) {
  return (
    <Button variant={variant} onClick={() => (document.getElementById(SHEET) as HTMLDialogElement | null)?.showModal()}>
      <Icon name="copy" className="size-5" />
      {label}
    </Button>
  );
}

/** Paste behind a button: a bottom sheet on phones, a centred dialog from 640 px. Closing keeps the text. */
export function PasteSheet({ lang, names }: { lang: Lang; names: string[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <dialog
      id={SHEET}
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto max-h-[90dvh] w-[min(100%-2rem,36rem)] overflow-y-auto rounded-card border border-hairline bg-surface p-0 text-text shadow-raised backdrop:bg-text/40 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-2">
        <h2 id={titleId} className="font-display text-xl font-semibold">{t(lang, "paste.open")}</h2>
        <button
          type="button"
          aria-label={t(lang, "paste.close")}
          onClick={() => ref.current?.close()}
          className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-full text-muted transition-colors duration-[120ms] hover:bg-raised hover:text-text"
        >
          <Icon name="x" className="size-5" />
        </button>
      </div>
      <PasteBox lang={lang} names={names} onDone={() => ref.current?.close()} />
    </dialog>
  );
}
