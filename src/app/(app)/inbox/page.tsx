import type { Metadata } from "next";
import { cookies } from "next/headers";
import { EmptyState } from "@/components/EmptyState";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { t } from "@/lib/strings";

export const metadata: Metadata = { title: "Inbox · KedaiAgent" };
export const dynamic = "force-dynamic";

/** Nothing picked yet. Only seen from 1024 px, beside the list (the layout hides it on phones). */
export default async function InboxPage() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  return (
    <div className="grid min-h-dvh place-items-center p-8">
      <EmptyState icon="inbox" title={t(lang, "inbox.pick")} why={t(lang, "inbox.pick_why")} />
    </div>
  );
}
