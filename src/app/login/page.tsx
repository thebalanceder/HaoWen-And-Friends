import Image from "next/image";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { userDb } from "@/lib/db";
import { t, type StringKey } from "@/lib/strings";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Log masuk · KedaiAgent" };
export const dynamic = "force-dynamic";

/** P13: sign in with email + password. Already signed in with an account → straight to Tonight. */
export default async function LoginPage() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const { data: { user } } = await (await userDb()).auth.getUser();
  if (user && !user.is_anonymous) redirect("/tonight");

  return (
    <main className="mx-auto grid max-w-120 gap-2 px-4 py-8 sm:py-12">
      <Image src="/logo.png" alt="KedaiAgent" width={1059} height={231} priority className="h-9 w-auto" />
      <PageHeader title={s("login.title")} subtitle={s("login.intro")} lang={lang} />
      <Card>
        <LoginForm lang={lang} />
      </Card>
    </main>
  );
}
