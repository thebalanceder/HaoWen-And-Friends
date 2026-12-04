"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptimistic, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { setShopStatusAction } from "@/app/(app)/actions";
import { signOut } from "@/app/login/actions";
import type { ShopStatus } from "@/lib/schemas";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { buttonClass } from "./Button";
import { Icon, type IconName } from "./Icon";
import { LangToggle } from "./LangToggle";
import { SideNav } from "./SideNav";
import { TabBar, type Tab } from "./TabBar";

const tabFor = (path: string): Tab | null => {
  const first = path.split("/")[1];
  return first === "tonight" || first === "inbox" || first === "orders" || first === "shop" ? first : null;
};

/** TabBar wired to the current URL. */
export function AppTabBar({ lang, badges }: { lang: Lang; badges?: Partial<Record<Tab, number>> }) {
  return <TabBar current={tabFor(usePathname())} lang={lang} badges={badges} />;
}

/** SideNav (rail or sidebar) wired to the current URL. */
export function AppSideNav(props: Omit<ComponentProps<typeof SideNav>, "current">) {
  return <SideNav current={tabFor(usePathname())} {...props} />;
}

const STATUSES: { id: ShopStatus; icon: IconName; label: StringKey; dot: string }[] = [
  { id: "open", icon: "check", label: "shell.status.open", dot: "bg-primary text-on-primary" },
  { id: "full", icon: "clock", label: "shell.status.full", dot: "bg-look text-canvas" },
  { id: "closed", icon: "x", label: "shell.status.closed", dot: "bg-alert text-canvas" },
];
/** The saved shop status (#148), shown at once on a tap and saved in the background. A failed save goes back. */
function useShopStatus(saved: ShopStatus) {
  const [status, show] = useOptimistic(saved);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  const set = (next: ShopStatus) =>
    start(async () => {
      show(next);
      setFailed(!(await setShopStatusAction(next)));
    });
  return [status, set, failed] as const;
}

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "K";

function ShopMark({ name }: { name: string }) {
  return (
    <Link href="/" aria-label={name} className="grid size-11 shrink-0 place-items-center rounded-control bg-text font-display text-base font-semibold text-highlight">
      {initials(name)}
    </Link>
  );
}

/**
 * Seller app shell. < 600 px: top bar + bottom tabs. 600–1023: top bar + icon rail. ≥ 1024: sidebar with shop name,
 * shop status and links out. Pages get the full width beside the nav and lay out their own columns.
 */
export function AppShell({
  lang, shopName, shopStatus, badges, children,
}: { lang: Lang; shopName: string; shopStatus: ShopStatus; badges: Partial<Record<Tab, number>>; children: ReactNode }) {
  const s = (k: StringKey) => t(lang, k);
  const [status, setStatus, failed] = useShopStatus(shopStatus);
  const failNote = failed ? <p role="status" className="text-sm font-semibold text-bad">{s("shell.status.failed")}</p> : null;
  const current = STATUSES.find((x) => x.id === status)!;
  const next = STATUSES[(STATUSES.indexOf(current) + 1) % STATUSES.length]!;

  const sidebarHeader = (
    <div className="grid gap-6">
      <div className="flex items-center gap-3">
        <ShopMark name={shopName} />
        <p className="font-display text-xl leading-tight font-semibold text-balance">{shopName}</p>
      </div>
      <fieldset className="grid gap-1">
        <legend className="px-1 pb-2 text-sm font-semibold text-muted">{s("shell.status")}</legend>
        <div className="grid gap-1 rounded-card bg-raised p-1">
          {STATUSES.map((x) => (
            <label
              key={x.id}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 text-sm font-semibold text-text-2 transition-colors duration-[120ms] hover:bg-surface/60 has-checked:bg-surface has-checked:text-text has-checked:shadow-raised has-focus-visible:outline-2 has-focus-visible:outline-focus"
            >
              <input type="radio" name="shop-status" value={x.id} checked={status === x.id} onChange={() => setStatus(x.id)} className="sr-only" />
              <span className={`grid size-6 place-items-center rounded-full ${status === x.id ? x.dot : "text-muted"}`}>
                <Icon name={x.icon} className="size-4" />
              </span>
              {s(x.label)}
            </label>
          ))}
        </div>
        {failNote ? <div className="px-1 pt-1">{failNote}</div> : null}
      </fieldset>
    </div>
  );

  const signOutButton = (
    <form action={signOut}>
      <button type="submit" className={`${buttonClass("quiet")} px-3 text-sm`}>{s("action.sign_out")}</button>
    </form>
  );

  const outLinks = (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
      <Link href="/" className="text-muted underline-offset-4 hover:text-text hover:underline">{s("shell.home")}</Link>
      <Link href="/demo" className="text-primary underline-offset-4 hover:underline">{s("shell.demo")}</Link>
    </div>
  );

  return (
    <div className="min-h-dvh min-[600px]:grid min-[600px]:grid-cols-[auto_minmax(0,1fr)]">
      {/* rail: 600–1023 */}
      <div className="sticky top-0 hidden h-dvh min-[600px]:block lg:hidden">
        <AppSideNav variant="rail" lang={lang} badges={badges} />
      </div>
      {/* sidebar: ≥ 1024 */}
      <div className="sticky top-0 hidden h-dvh lg:flex lg:flex-col">
        <div className="min-h-0 flex-1">
          <AppSideNav variant="sidebar" lang={lang} badges={badges} header={sidebarHeader} />
        </div>
        <div className="grid gap-3 border-r border-t border-hairline bg-raised px-6 py-4">
          {outLinks}
          <div className="flex flex-wrap items-center gap-2">
            <LangToggle lang={lang} label={s("word.language")} />
            {signOutButton}
          </div>
        </div>
      </div>

      <div className="min-w-0 pb-[calc(72px+env(safe-area-inset-bottom))] min-[600px]:pb-0">
        {/* top bar below 1024: shop, status pill, links out, language */}
        <header className="flex min-h-16 items-center gap-3 border-b border-hairline px-4 lg:hidden">
          <ShopMark name={shopName} />
          <p className="min-w-0 truncate font-semibold">{shopName}</p>
          <button
            type="button"
            onClick={() => setStatus(next.id)}
            aria-label={`${s("shell.status")}: ${s(current.label)}`}
            className="ml-auto inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-primary bg-primary-soft px-3 text-sm font-semibold text-primary"
          >
            <Icon name={current.icon} className="size-4" />
            <span className="max-[399px]:sr-only">{s(current.label)}</span>
          </button>
          <Link href="/demo" className="hidden text-sm font-semibold text-primary underline-offset-4 hover:underline min-[600px]:inline">
            {s("shell.demo")}
          </Link>
          <LangToggle lang={lang} label={s("word.language")} />
          {/* no room next to the shop name on a phone: there it sits with the links at the end of the page */}
          <div className="hidden min-[600px]:block">{signOutButton}</div>
        </header>
        {failNote ? <div className="border-b border-hairline px-4 py-2 lg:hidden">{failNote}</div> : null}
        {children}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 lg:hidden">
          {outLinks}
          <div className="min-[600px]:hidden">{signOutButton}</div>
        </div>
      </div>

      <div className="min-[600px]:hidden">
        <AppTabBar lang={lang} badges={badges} />
      </div>
    </div>
  );
}
