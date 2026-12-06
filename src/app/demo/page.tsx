// P09 Try demo, U7 redesign: the server reads the BM/EN cookie, the client runs the private demo.
import { cookies } from "next/headers";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { Demo } from "./Demo";
import { DropShopQuery } from "./DropShopQuery";
import { t } from "@/lib/strings";

export async function generateMetadata() {
  return { title: `${t(toLang((await cookies()).get(LANG_COOKIE)?.value), "demo.page_title")} · KedaiAgent` };
}

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ shop?: string }> }) {
  const { shop } = await searchParams;
  return (
    <>
      <Demo lang={toLang((await cookies()).get(LANG_COOKIE)?.value)} shop={typeof shop === "string" ? shop : undefined} />
      <DropShopQuery />
    </>
  );
}
