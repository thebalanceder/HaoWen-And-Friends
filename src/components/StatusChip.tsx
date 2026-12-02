import type { Lang } from "@/lib/strings";
import { t } from "@/lib/strings";
import { Icon } from "./Icon";
import { statusMeta, type StatusKind, type Tone } from "./status";
import type { ComponentProps } from "react";

// Colour comes from the tone, but the icon and the word always carry the meaning.
export const toneClass: Record<Tone, string> = {
  ok: "text-ok border-ok/45 bg-ok/10",
  look: "text-look border-look/45 bg-look/10",
  bad: "text-bad border-bad/45 bg-bad/10",
  wait: "text-wait border-wait/45 bg-wait/10",
  change: "text-change border-change/45 bg-change/10",
  plain: "text-muted border-hairline bg-surface",
};

type Props<K extends StatusKind> = {
  kind: K;
  value: Parameters<typeof statusMeta<K>>[1];
  lang: Lang;
} & Omit<ComponentProps<"span">, "children">;

export function StatusChip<K extends StatusKind>({ kind, value, lang, className = "", ...rest }: Props<K>) {
  const m = statusMeta(kind, value);
  return (
    <span
      data-tone={m.tone}
      className={`inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-full border px-3 pl-2 text-sm font-semibold ${toneClass[m.tone]} ${className}`}
      {...rest}
    >
      <Icon name={m.icon} className="size-4" />
      {t(lang, m.word)}
    </span>
  );
}
