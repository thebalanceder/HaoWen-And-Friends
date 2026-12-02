import type { ComponentProps } from "react";
import type { Label } from "@/lib/schemas";
import { t, type Lang } from "@/lib/strings";
import { Icon } from "./Icon";
import { statusMeta } from "./status";

type Props = { label: Label; lang: Lang; selected?: boolean } & Omit<ComponentProps<"button">, "children">;

/** A message label the seller can tap to change (one-tap relabel). */
export function LabelChip({ label, lang, selected = false, className = "", type = "button", ...rest }: Props) {
  const m = statusMeta("label", label);
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={`inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border px-3 text-sm font-semibold transition-colors duration-[120ms] ${
        selected ? "border-text bg-raised text-text" : "border-hairline bg-surface text-text hover:bg-raised"
      } ${className}`}
      {...rest}
    >
      <Icon name={m.icon} className={`size-4 ${selected ? "text-text" : "text-muted"}`} />
      {t(lang, m.word)}
    </button>
  );
}
