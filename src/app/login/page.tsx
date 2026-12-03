import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { LangToggle } from "@/components/LangToggle";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { userDb } from "@/lib/db";
import { t, type StringKey } from "@/lib/strings";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Log masuk · KedaiAgent" };
export const dynamic = "force-dynamic";

/** P13: sign in with an email link. Already signed in with an email → straight to Tonight. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string | string[] }> }) {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);
  const { data: { user } } = await (await userDb()).auth.getUser();
  if (user && !user.is_anonymous) redirect("/tonight");
  const linkFailed = (await searchParams).e === "link";

  return (
    <>
      <header className="border-b border-hairline bg-canvas">
        <div className="mx-auto flex min-h-14 max-w-120 items-center justify-between gap-3 px-4">
          <p className="text-lg font-semibold tracking-tight">KedaiAgent</p>
          <LangToggle lang={lang} label={s("word.language")} />
        </div>
      </header>
      <main className="mx-auto grid max-w-120 gap-4 px-4 py-8">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{s("login.title")}</h1>
          <p className="text-muted">{s("login.intro")}</p>
        </div>
        {linkFailed ? (
          <p role="alert" className="rounded-control border border-bad/40 bg-bad/15 px-3 py-2 text-sm text-bad">
            {s("login.link_failed")}
          </p>
        ) : null}
        <Card>
          <LoginForm lang={lang} />
        </Card>
      </main>
    </>
  );
}
