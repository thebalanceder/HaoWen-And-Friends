import { cookies } from "next/headers";
import { AppShell } from "@/components/AppTabBar";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { serverDb } from "@/lib/serverDb";
import { currentShopId } from "./inbox/shop";

type ShellData = { name: string; drafts: number; look: number };

// Shop name and nav badges: drafts waiting her tap (Tonight) and messages needing a look (Inbox).
async function loadShell(shopId: string): Promise<ShellData | null> {
  try {
    const { rows } = await serverDb().query<{ name: string | null; drafts: string; look: string }>(
      `select (select name from shops where id = $1) as name,
         (select count(*) from messages where shop_id = $1 and direction = 'out' and status = 'draft') as drafts,
         (select count(*) from messages where shop_id = $1 and direction = 'in' and status in ('needs_review', 'ai_paused')) as look`,
      [shopId],
    );
    const r = rows[0];
    return r ? { name: r.name ?? "KedaiAgent", drafts: Number(r.drafts), look: Number(r.look) } : null;
  } catch (e) {
    console.error("shell: load failed", e);
    return null;
  }
}

// Seller app shell: bottom tabs / icon rail / sidebar by width. Login guard comes in P13.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const data = await loadShell(await currentShopId());
  return (
    <AppShell lang={lang} shopName={data?.name ?? "KedaiAgent"} badges={{ tonight: data?.drafts, inbox: data?.look }}>
      {children}
    </AppShell>
  );
}
