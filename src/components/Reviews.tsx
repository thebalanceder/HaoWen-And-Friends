import { t, type Lang } from "@/lib/strings";
import type { ReviewSummary } from "@/lib/reviews";
import { StatCard } from "./StatCard";

/** Average stars and the newest reviews (Stats, and one customer's page). Nothing when there are none and `quiet`. */
export function Reviews({ r, lang, quiet = false }: { r: ReviewSummary; lang: Lang; quiet?: boolean }) {
  if (quiet && !r.count) return null;
  return (
    <section aria-labelledby="reviews" className="grid gap-3">
      <h2 id="reviews" className="text-xl font-semibold">{t(lang, "stats.reviews")}</h2>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,16rem)_1fr]">
        <StatCard label={t(lang, "stats.reviews_avg")} value={r.avg === null ? "–" : `${r.avg.toFixed(1)} ★`}
          comparison={`${r.count} ${t(lang, "stats.reviews_count")}`} />
        {r.recent.length ? (
          <ul className="grid gap-2">
            {r.recent.map((x, i) => (
              <li key={i} className="grid gap-0.5 rounded-control border border-hairline bg-surface px-4 py-3">
                <p className="font-semibold">
                  <span aria-label={`${x.stars} / 5`}>{"★".repeat(x.stars)}<span className="text-muted">{"★".repeat(5 - x.stars)}</span></span>
                  <span className="ml-2 font-normal text-muted">{x.customer}</span>
                </p>
                {x.comment ? <p className="break-words">{x.comment}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t(lang, "stats.reviews_none")}</p>
        )}
      </div>
    </section>
  );
}
