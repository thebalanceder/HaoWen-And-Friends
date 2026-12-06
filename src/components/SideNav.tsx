import Link from "next/link";
import type { ReactNode } from "react";
import { t, type Lang } from "@/lib/strings";
import { Icon } from "./Icon";
import { badgeText, tabs, type Tab } from "./TabBar";

type Props = {
  variant: "rail" | "sidebar";
  current: Tab | null;
  lang: Lang;
  badges?: Partial<Record<Tab, number>>;
  /** Sidebar only: shop name and status, above the tabs. */
  header?: ReactNode;
};

/** The tab bar for wider screens: an icon rail (600–1023 px) or a sidebar (≥1024 px). Same tabs and badges. */
export function SideNav({ variant, current, lang, badges = {}, header }: Props) {
  const rail = variant === "rail";
  return (
    <nav
      aria-label={t(lang, "tab.main")}
      className={`flex h-full flex-col gap-6 border-r border-hairline bg-raised ${rail ? "w-22 items-center px-2 py-4" : "w-68 px-4 py-6"}`}
    >
      {!rail && header ? <div className="px-2">{header}</div> : null}
      <ul className={`grid w-full ${rail ? "gap-3" : "gap-1"}`}>
        {tabs.map((tab) => {
          const active = tab.id === current;
          const badge = badges[tab.id];
          return (
            <li key={tab.id}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`group flex rounded-control text-sm font-semibold transition-colors duration-[120ms] ${
                  rail ? "flex-col items-center gap-1 py-1 text-center leading-tight" : "min-h-11 items-center gap-3 px-3"
                } ${active ? "text-text" : "text-muted hover:text-text"} ${!rail && active ? "bg-surface shadow-raised" : ""} ${
                  !rail && !active ? "hover:bg-sunken" : ""
                }`}
              >
                <span
                  className={`relative grid place-items-center rounded-full transition-colors duration-[120ms] ${
                    rail ? "h-8 w-14" : ""
                  } ${active ? "text-primary" : ""} ${rail && active ? "bg-primary-soft" : ""} ${
                    rail && !active ? "group-hover:bg-sunken" : ""
                  }`}
                >
                  <Icon name={tab.icon} className="size-5" />
                  {rail && badge ? <Badge n={badge} label={badgeText(lang, tab, badge)} className="absolute -top-1 right-1" /> : null}
                </span>
                {t(lang, tab.label)}
                {!rail && badge ? <Badge n={badge} label={badgeText(lang, tab, badge)} className="ml-auto" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Badge({ n, label, className }: { n: number; label: string; className: string }) {
  return (
    <span title={label} className={`min-w-5 rounded-full bg-wait px-1.5 text-center text-xs leading-5 font-bold text-canvas tabular-nums ${className}`}>
      {n}
      <span className="sr-only">{label.slice(String(n).length)}</span>
    </span>
  );
}
