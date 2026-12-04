import { cookies } from "next/headers";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { Skeleton } from "@/components/Skeleton";
import { t } from "@/lib/strings";

export default async function OrdersLoading() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  return (
    <main className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <h1 className="text-3xl font-semibold sm:text-4xl">{t(lang, "tab.orders")}</h1>
      <div className="grid gap-3 lg:grid-cols-3 lg:gap-6">
        {[0, 1, 2].map((i) => <Skeleton key={i} label={t(lang, "orders.loading")} lines={4} />)}
      </div>
    </main>
  );
}
