import { Icon } from "@/components/Icon";
import { t, type Lang } from "@/lib/strings";
import type { FixResult } from "./fix";

/** What a fix button says when it didn't go through. Announced to screen readers. */
export function FixNote({ result, lang }: { result: FixResult | null; lang: Lang }) {
  if (!result || result.ok) return null;
  const tone = result.error === "failed" ? "text-bad" : "text-look";
  return (
    <p role="status" className={`flex items-start gap-2 text-sm ${tone}`}>
      <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
      <span className="text-text">{t(lang, `fix.${result.error}`)}</span>
    </p>
  );
}
