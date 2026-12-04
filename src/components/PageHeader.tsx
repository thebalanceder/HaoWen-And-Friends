import type { ReactNode } from "react";
import { t, type Lang } from "@/lib/strings";
import { LangToggle } from "./LangToggle";

type Props = { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; lang?: Lang };

/** The same header on every page: title, one line under it, actions, then the BM/EN switch. */
export function PageHeader({ title, subtitle, actions, lang }: Props) {
  return (
    <header className="flex flex-wrap items-end gap-x-4 gap-y-3 pb-6">
      <div className="min-w-0 flex-1 basis-60">
        <h1 className="text-3xl font-semibold sm:text-4xl">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
      </div>
      {actions || lang ? (
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {lang ? <LangToggle lang={lang} label={t(lang, "word.language")} /> : null}
        </div>
      ) : null}
    </header>
  );
}
