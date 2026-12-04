"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { t, type Lang } from "@/lib/strings";
import { undoChange } from "./actions";

/** Undo the order's latest change. On success the page reloads its data and the card shows "Undone". */
export function UndoButton({ activityId, lang }: { activityId: number; lang: Lang }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="grid gap-2">
      <Button
        variant="quiet"
        loading={pending}
        disabled={pending}
        onClick={() => start(async () => setFailed(!(await undoChange(activityId)).ok))}
      >
        <Icon name="undo" />
        {t(lang, "action.undo")}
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
