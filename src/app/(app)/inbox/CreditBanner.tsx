// #123: ILMU said 402. Nothing is lost: messages are saved and wait in "Needs a look" until credit is back.
import { Banner } from "@/components/ChangeCard";
import { t, type Lang } from "@/lib/strings";

export function CreditBanner({ lang }: { lang: Lang }) {
  return (
    <Banner>
      <span className="font-semibold">{t(lang, "reason.no_credit")}</span>{" "}
      <span className="text-muted">{t(lang, "credit.hint")}</span>
    </Banner>
  );
}
