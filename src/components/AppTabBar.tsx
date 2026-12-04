"use client";

import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import type { Lang } from "@/lib/strings";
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
