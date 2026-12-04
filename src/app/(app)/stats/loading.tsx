import { cookies } from "next/headers";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { t } from "@/lib/strings";

/** Same frame as the page: title, then the 2-column tile grid (4 columns from 1024 px). */
export default async function StatsLoading() {
  const label = t(toLang((await cookies()).get(LANG_COOKIE)?.value), "stats.loading");
  return (
    <main aria-busy className="mx-auto max-w-7xl px-4 pt-6 pb-10 sm:px-6 lg:px-10 lg:pt-10">
      <div className="grid gap-2 pb-6">
        <span className="block h-9 w-40 animate-pulse rounded-md bg-sunken" />
        <span className="block h-4 w-56 animate-pulse rounded-md bg-raised" />
      </div>
      <div role="status" aria-label={label} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <span key={i} className="block h-28 animate-pulse rounded-card bg-raised" />)}
      </div>
    </main>
  );
}
