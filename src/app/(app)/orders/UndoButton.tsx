"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { t, type Lang } from "@/lib/strings";
import { undoChange } from "./actions";
import type { UndoTarget } from "./orders";

/** #157: undo the order's latest cancel, collected or change. The page refreshes with the next one to undo, if any. */
export function UndoButton({ target, lang }: { target: UndoTarget; lang: Lang }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  return (
    <div className="grid justify-items-start gap-1">
      <Button
        variant="quiet"
        className="-ml-2 px-2 text-sm"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await undoChange(target.id);
            setFailed(!r.ok);
          })
        }
      >
        <Icon name="swap" className="size-4" />
        {t(lang, `orders.undo.${target.kind}`)}
      </Button>
      {failed ? (
        <p role="status" className="flex items-start gap-2 text-sm text-bad">
          <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
          <span className="text-text">{t(lang, "orders.undo_failed")}</span>
        </p>
      ) : null}
    </div>
  );
}
