import { cookies } from "next/headers";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { Skeleton } from "@/components/Skeleton";
import { t } from "@/lib/strings";

export default async function ThreadLoading() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  return (
    <div className="mx-auto grid max-w-180 gap-4 px-4 py-6 sm:px-6 lg:px-8">
      <Skeleton label={t(lang, "inbox.thread_loading")} lines={2} />
      <Skeleton label={t(lang, "inbox.thread_loading")} lines={4} />
    </div>
  );
}
