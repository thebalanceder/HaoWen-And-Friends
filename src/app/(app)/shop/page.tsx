import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { ShopSettings } from "./ShopSettings";

export const metadata: Metadata = { title: "Shop · KedaiAgent" };

export default async function ShopPage() {
  return <ShopSettings lang={toLang((await cookies()).get(LANG_COOKIE)?.value)} />;
}
