"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { StatusChip } from "@/components/StatusChip";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { Avatar } from "./Avatar";
import type { CustomerRow, Filter } from "./inbox";

// type-only import: inbox.ts is server code
export type ListRow = CustomerRow & { time: string; waiting: boolean };

const CHIP: Record<Filter, StringKey> = {
  orders: "chip.orders", questions: "chip.questions", cancel: "chip.cancel", complaint: "chip.complaint",
};
const FILTERS = Object.keys(CHIP) as Filter[];

/** Filter chips over one row per customer. Rows waiting on her come first, marked with a left rule. */
export function InboxRows({ rows, counts, lang }: { rows: ListRow[]; counts: Record<Filter, number>; lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  const [filter, setFilter] = useState<Filter | null>(null);
  const { customerId } = useParams<{ customerId?: string }>();
  const shown = filter ? rows.filter((r) => r.flags[filter]) : rows;
  // ids from the last refresh: only rows not among them slide in (not on first load, not on a filter change)
  const seen = useRef<Set<string> | null>(null);
  const known = seen.current;
  useEffect(() => {
    seen.current = new Set(rows.map((r) => r.id));
  }, [rows]);
  const chip = (on: boolean) =>
    `inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors duration-[120ms] ${
      on ? "border-text bg-text text-canvas" : "border-hairline-2 bg-surface text-text hover:bg-raised"
    }`;

  return (
    <>
      <div role="group" aria-label={s("inbox.filters")} className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:-mx-5 lg:flex-wrap lg:px-5">
        <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)} className={chip(filter === null)}>
          {s("chip.all")}
        </button>
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(filter === f ? null : f)} className={chip(filter === f)}>
            {s(CHIP[f])}
            <span className={`tabular-nums ${filter === f ? "" : "text-muted"}`}>{counts[f]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="grid justify-items-start gap-2 rounded-card border border-dashed border-hairline-2 p-4">
          <p className="font-semibold">{s("inbox.no_match")}</p>
          <button type="button" onClick={() => setFilter(null)} className="min-h-11 cursor-pointer font-semibold text-primary underline underline-offset-4">
            {s("inbox.show_all")}
          </button>
        </div>
      ) : (
        <ul aria-label={s("tab.inbox")} className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-surface">
          {shown.map((r) => <Row key={r.id} row={r} selected={r.id === customerId} fresh={known !== null && !known.has(r.id)} lang={lang} />)}
        </ul>
      )}
    </>
  );
}

function Row({ row, selected, fresh, lang }: { row: ListRow; selected: boolean; fresh: boolean; lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  const rule = row.flags.complaint ? "before:bg-bad" : "before:bg-look";
  const reason = row.flags.complaint ? "complaint" : row.flags.cancel ? "cancel" : row.flags.questions ? "question" : row.last.label;
  return (
    // a row new since the last refresh fades and slides in (none of it under reduced motion)
    <li className={fresh ? "transition-[opacity,translate] duration-300 ease-out starting:-translate-y-1 starting:opacity-0 motion-reduce:transition-none" : undefined}>
      <Link
        href={`/inbox/${row.id}`}
        aria-current={selected ? "page" : undefined}
        className={`relative flex gap-3 p-4 transition-colors duration-[120ms] hover:bg-raised focus-visible:bg-raised aria-[current=page]:bg-raised ${
          row.waiting ? `before:absolute before:inset-y-3 before:left-0 before:w-1 before:rounded-r-full ${rule}` : ""
        }`}
      >
        <Avatar name={row.name} />
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 truncate font-semibold">{row.name}</span>
            <time dateTime={row.last.sentAt} className="ml-auto shrink-0 text-sm text-muted tabular-nums">{row.time}</time>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            {/* the chip says why the row waits (never the rule's colour alone), else the latest label */}
            {row.flags.look ? (
              <StatusChip kind="message" value="needs_review" lang={lang} className="min-h-6 shrink-0" />
            ) : reason ? (
              <StatusChip kind="label" value={reason} lang={lang} className="min-h-6 shrink-0" />
            ) : null}
            <p className="min-w-0 truncate text-sm text-muted">
              {row.last.channel === "simulator" ? <span className="font-semibold text-look">{s("channel.simulator")} · </span> : null}
              {row.last.text ?? s("inbox.image")}
            </p>
          </div>
        </div>
      </Link>
    </li>
  );
}
