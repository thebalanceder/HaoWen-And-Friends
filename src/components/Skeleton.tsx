/** Card-shaped loading placeholder. `label` is read out instead of the bars. */
export function Skeleton({ label, lines = 3 }: { label: string; lines?: number }) {
  const widths = ["w-3/5", "w-4/5", "w-2/5", "w-1/2"];
  return (
    <div
      role="status"
      aria-label={label}
      className="grid gap-3 rounded-card border border-hairline bg-surface p-4 shadow-raised"
    >
      <span className="block h-5 w-1/3 animate-pulse rounded-md bg-sunken" />
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className={`block h-3.5 animate-pulse rounded-md bg-raised ${widths[i % widths.length]}`} />
      ))}
    </div>
  );
}
