"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { t, type Lang } from "@/lib/strings";
import { nextTrack, type Track } from "@/lib/track";
import { advanceAction, orderAction } from "./actions";
import type { FixResult } from "./fix";
import { FixNote } from "./FixNote";
import { markChanged } from "./Notify";

/** Next step (Received → Preparing → Ready → Collected) / Cancel for a live order. Cancel takes a second tap within 4 s. */
export function OrderButtons({ orderId, track, lang }: { orderId: string; track: Track; lang: Lang }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"done" | "cancel" | null>(null);
  const [arm, setArm] = useState(false);
  const [result, setResult] = useState<FixResult | null>(null);

  useEffect(() => {
    if (!arm) return;
    const id = setTimeout(() => setArm(false), 4000);
    return () => clearTimeout(id);
  }, [arm]);

  const next = nextTrack(track);
  const run = (kind: "done" | "cancel") => {
    setBusy(kind);
    setArm(false);
    start(async () => {
      const r = kind === "done" ? await advanceAction(orderId) : await orderAction(orderId, kind);
      if (r.ok) markChanged(orderId); // opens "Notify customer" on the refreshed card
      setResult(r);
    });
  };

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" aria-label={`${t(lang, "track.next")}: ${t(lang, `track.${next ?? "collected"}`)}`}
          loading={pending && busy === "done"} disabled={pending || !next} onClick={() => run("done")}>
          <Icon name={next === "collected" ? "check" : "arrow"} />
          <span className="min-w-0 text-center leading-tight">{t(lang, `track.${next ?? "collected"}`)}</span>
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
      <p aria-live="polite" className="text-sm text-bad">{arm ? t(lang, "orders.cancel_hint") : ""}</p>
      <FixNote result={result} lang={lang} />
    </div>
  );
}
