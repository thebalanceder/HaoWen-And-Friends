import type { ReactNode } from "react";

type Props = {
  label: ReactNode;
  /** The figure, e.g. "RM38.50". Shown in tabular numbers. */
  value: ReactNode;
  /** Comparison line, e.g. "+RM6 vs Sabtu lepas". */
  comparison?: ReactNode;
  /** Dark profit hero: bigger figure, turmeric comparison. */
  hero?: boolean;
};

/** A label, one big figure and how it compares. */
export function StatCard({ label, value, comparison, hero = false }: Props) {
  return (
    <div
      className={`grid min-w-0 content-start gap-1 rounded-card border p-4 ${
        hero ? "theme-dark glow-pandan border-transparent p-6 sm:p-8" : "border-hairline bg-surface shadow-raised"
      }`}
    >
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className={`font-display font-semibold tracking-tight tabular-nums ${hero ? "text-5xl" : "text-3xl"}`}>{value}</p>
      {comparison ? (
        <p className={`text-sm font-semibold ${hero ? "text-highlight" : "text-muted"}`}>{comparison}</p>
      ) : null}
    </div>
  );
}
