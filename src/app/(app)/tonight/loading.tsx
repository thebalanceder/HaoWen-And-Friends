import { cookies } from "next/headers";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { Skeleton } from "@/components/Skeleton";
import { t } from "@/lib/strings";

/** Same frame as the page: hero + figures, then cards, with the batch beside them from 1024 px. */
export default async function TonightLoading() {
  const label = t(toLang((await cookies()).get(LANG_COOKIE)?.value), "u3.loading");
  return (
    <main aria-busy className="mx-auto max-w-7xl px-4 pt-6 pb-10 sm:px-6 lg:px-10 lg:pt-10">
      <div className="grid gap-2 pb-6">
        <span className="block h-9 w-48 animate-pulse rounded-md bg-sunken" />
        <span className="block h-4 w-64 animate-pulse rounded-md bg-raised" />
      </div>
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-8">
        <div className="grid gap-6">
          <div className="h-56 animate-pulse rounded-card bg-text/85" role="status" aria-label={label} />
          <Skeleton label={label} lines={4} />
          <Skeleton label={label} lines={4} />
        </div>
        <Skeleton label={label} lines={6} />
      </div>
    </main>
  );
}
