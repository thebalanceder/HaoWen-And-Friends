"use client";

import { useEffect, useRef, useState } from "react";

/** The hero figure: "RM" small, ringgit big, sen smaller. Counts up from the last value it showed (not on reduced motion). */
export function Profit({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 700);
      setShown(start + (value - start) * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  const [ringgit, sen] = Math.abs(shown).toFixed(2).split(".");
  return (
    <p className="flex items-baseline font-display font-semibold tracking-tight tabular-nums" aria-label={`RM${value.toFixed(2)}`}>
      <span className="mr-1 text-2xl text-muted">{shown < 0 ? "−RM" : "RM"}</span>
      <span className="text-5xl">{Number(ringgit).toLocaleString("en-MY")}</span>
      <span className="text-2xl text-muted">.{sen}</span>
    </p>
  );
}
