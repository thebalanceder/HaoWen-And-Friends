import { cookies } from "next/headers";
import { AppTabBar } from "@/components/AppTabBar";
import { LANG_COOKIE, toLang } from "@/components/lang";

// Seller app shell: phone-first column with the bottom tab bar. Login guard comes in P13.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  return (
    <div className="min-h-dvh pb-[calc(72px+env(safe-area-inset-bottom))]">
      {children}
      <AppTabBar lang={lang} />
    </div>
  );
}
