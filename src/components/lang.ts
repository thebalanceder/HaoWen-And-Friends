import type { Lang } from "@/lib/strings";

export const LANG_COOKIE = "lang";

/** BM unless the cookie says English. P13 adds the shop's saved language. */
export const toLang = (value: string | undefined): Lang => (value === "en" ? "en" : "ms");
