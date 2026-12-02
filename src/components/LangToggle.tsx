"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LANG_COOKIE } from "./lang";
import type { Lang } from "@/lib/strings";

/** BM / EN switch. Stores the choice in a cookie and re-renders the server components. */
export function LangToggle({ lang, label }: { lang: Lang; label: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const choose = (next: Lang) => {
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  };
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-hairline p-0.5">
      {(["ms", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => choose(l)}
          className={`min-h-11 min-w-12 cursor-pointer rounded-full px-3 text-sm font-semibold transition-colors duration-[120ms] ${
            lang === l ? "bg-raised text-text" : "text-muted hover:text-text"
          }`}
        >
          {l === "ms" ? "BM" : "EN"}
        </button>
      ))}
    </div>
  );
}
