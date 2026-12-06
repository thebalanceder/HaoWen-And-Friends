import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { AppShell } from "@/components/AppTabBar";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { DRAFT_WAITING, NEEDS_LOOK } from "@/lib/replies";
import { ShopStatus } from "@/lib/schemas";
import { serverDb } from "@/lib/serverDb";
import { currentShopId } from "./inbox/shop";

type ShellData = { name: string; status: ShopStatus; drafts: number; look: number };

// Shop name, shop status (#148) and nav badges (simulator messages never counted, AGENTS rule 8): drafts waiting her tap (Tonight) and messages needing a look (Inbox).
async function loadShell(): Promise<ShellData | null> {
  try {
    const shopId = await currentShopId();
    const { rows } = await serverDb().query<{ name: string | null; status: string | null; drafts: string; look: string }>(
      `select (select name from shops where id = $1) as name,
         (select status from shops where id = $1) as status,
         (select count(*) from messages d where d.shop_id = $1 and ${DRAFT_WAITING} and d.channel <> 'simulator') as drafts,
         (select count(*) from messages d where d.shop_id = $1 and ${NEEDS_LOOK} and d.channel <> 'simulator') as look`,
      [shopId],
    );
    const r = rows[0];
    return r ? { name: r.name ?? "KedaiAgent", status: ShopStatus.catch("open").parse(r.status), drafts: Number(r.drafts), look: Number(r.look) } : null;
  } catch (e) {
    unstable_rethrow(e); // let auth redirects through; a failed lookup just means no badges
    console.error("shell: load failed", e);
    return null;
  }
}

// Seller app shell: bottom tabs / icon rail / sidebar by width. The login check is currentShopId (P13).
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const data = await loadShell();
  return (
    <AppShell lang={lang} shopName={data?.name ?? "KedaiAgent"} shopStatus={data?.status ?? "open"} badges={{ tonight: data?.drafts, inbox: data?.look }}>
      {children}
    </AppShell>
  );
}
