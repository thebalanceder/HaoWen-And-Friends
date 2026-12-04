import Link from "next/link";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { Icon, type IconName } from "./Icon";

export type Tab = "tonight" | "inbox" | "orders" | "shop" | "stats";

export const tabs: { id: Tab; href: string; icon: IconName; label: StringKey }[] = [
  { id: "tonight", href: "/tonight", icon: "moon", label: "tab.tonight" },
  { id: "inbox", href: "/inbox", icon: "inbox", label: "tab.inbox" },
  { id: "orders", href: "/orders", icon: "list", label: "tab.orders" },
  { id: "shop", href: "/shop", icon: "shop", label: "tab.shop" },
  { id: "stats", href: "/stats", icon: "chart", label: "tab.stats" },
];

type Props = { current: Tab | null; lang: Lang; badges?: Partial<Record<Tab, number>> };

/** Bottom tab bar on phones. Pure: the caller passes the current tab. */
export function TabBar({ current, lang, badges = {} }: Props) {
  return (
    <nav
      aria-label={t(lang, "tab.main")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-canvas pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-120 grid-cols-5">
        {tabs.map((tab) => {
          const active = tab.id === current;
          const badge = badges[tab.id];
          return (
            <li key={tab.id}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`relative grid min-h-15 justify-items-center gap-0.5 py-2 text-sm font-semibold transition-colors duration-[120ms] ${
                  active
                    ? "text-primary before:absolute before:inset-x-[28%] before:-top-px before:h-0.5 before:rounded-full before:bg-primary"
                    : "text-muted hover:text-text"
                }`}
              >
                <Icon name={tab.icon} className="size-6" />
                {t(lang, tab.label)}
                {badge ? (
                  <span className="absolute left-[calc(50%+6px)] top-1 min-w-5 rounded-full bg-wait px-1 text-center text-xs leading-5 font-bold text-canvas tabular-nums">
                    {badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
