import { t, type Lang } from "@/lib/strings";
import { Icon } from "./Icon";

/** Blue before → after for an order change, e.g. "Seri muka 2 → 3". */
export function BeforeAfter({ item, before, after, lang }: { item: string; before: React.ReactNode; after: React.ReactNode; lang: Lang }) {
  return (
    <p className="flex flex-wrap items-center gap-3">
      <span className="font-semibold">{item}</span>
      <span className="text-xl tabular-nums text-muted line-through decoration-1">
        <span className="sr-only">{t(lang, "word.from")} </span>
        {before}
      </span>
      <Icon name="arrow" className="size-5 text-muted" />
      <span className="text-xl font-bold tabular-nums text-change">
        <span className="sr-only">{t(lang, "word.to")} </span>
        {after}
      </span>
    </p>
  );
}

/** Amber notice, e.g. "Saturday is full for seri muka (60/60)". */
export function Banner({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-card border border-look/50 bg-look/9 px-4 py-3">
      <Icon name="warn" className="mt-0.5 size-5 text-look" />
      <p>{children}</p>
    </div>
  );
}
