"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { t, type Lang } from "@/lib/strings";
import { orderAction } from "./actions";
import type { FixResult } from "./fix";
import { FixNote } from "./FixNote";

/** Collected / Cancel for a live order. Cancel takes a second tap within 4 s. */
export function OrderButtons({ orderId, lang }: { orderId: string; lang: Lang }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"done" | "cancel" | null>(null);
  const [arm, setArm] = useState(false);
  const [result, setResult] = useState<FixResult | null>(null);

  useEffect(() => {
    if (!arm) return;
    const id = setTimeout(() => setArm(false), 4000);
    return () => clearTimeout(id);
  }, [arm]);

  const run = (kind: "done" | "cancel") => {
    setBusy(kind);
    setArm(false);
    start(async () => setResult(await orderAction(orderId, kind)));
  };

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" loading={pending && busy === "done"} disabled={pending} onClick={() => run("done")}>
          <Icon name="check" />
          {t(lang, "orders.mark_done")}
        </Button>
        <Button
          variant={arm ? "secondary" : "quiet"}
          className={arm ? "border-bad/60 text-bad" : ""}
          loading={pending && busy === "cancel"}
          disabled={pending}
          onClick={() => (arm ? run("cancel") : setArm(true))}
        >
          {arm ? t(lang, "orders.cancel_confirm") : t(lang, "orders.cancel")}
        </Button>
      </div>
      <p aria-live="polite" className="text-sm text-bad empty:hidden">{arm ? t(lang, "orders.cancel_hint") : ""}</p>
      <FixNote result={result} lang={lang} />
    </div>
  );
}
