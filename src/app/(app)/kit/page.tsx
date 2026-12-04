import { cookies } from "next/headers";
import type { Metadata } from "next";
import { Label, MessageStatus, Order } from "@/lib/schemas";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { Button } from "@/components/Button";
import { Bubble, Card, CardHead } from "@/components/Card";
import { Banner, BeforeAfter } from "@/components/ChangeCard";
import { EmptyState } from "@/components/EmptyState";
import { Field } from "@/components/Field";
import { Icon, type IconName } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { SideNav } from "@/components/SideNav";
import { Skeleton } from "@/components/Skeleton";
import { StatCard } from "@/components/StatCard";
import { LabelChip } from "@/components/LabelChip";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { StatusChip } from "@/components/StatusChip";

export const metadata: Metadata = { title: "UI kit · KedaiAgent" };

// U0 Done-check page: every component at 375 px, no horizontal scroll. All data below is sample data.
export default async function KitPage() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);

  return (
    <>
      <main className="mx-auto max-w-5xl px-4 pt-8 sm:px-8">
        <PageHeader title={s("kit.title")} subtitle={s("kit.sample")} lang={lang} actions={<Button variant="secondary"><Icon name="camera" />Slip</Button>} />

        <Section title="Tokens" note="cream · ink · pandan · chili · turmeric (dark only)">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SWATCHES.map(([name, cls]) => (
              <div key={name} className="overflow-hidden rounded-control border border-hairline bg-surface">
                <span className={`block h-12 ${cls}`} />
                <p className="px-3 py-2 text-sm font-semibold">{name}</p>
              </div>
            ))}
          </div>
          <div className="theme-dark mt-3 flex flex-wrap items-center gap-3 rounded-card p-4">
            <span className="font-semibold text-highlight">turmeric</span>
            <span className="text-primary">pandan</span>
            <span className="text-bad">chili</span>
            <span className="text-muted">muted on ink</span>
          </div>
        </Section>

        <Section title="Type" note="14 / 16 / 20 / 28 / 36 / 48 · Fraunces + Plus Jakarta Sans">
          <div className="grid gap-2">
            <p className="font-display text-5xl font-semibold tabular-nums">RM38.50</p>
            <p className="font-display text-4xl font-semibold">Malam ini</p>
            <p className="font-display text-3xl font-semibold">Tunggu kelulusan</p>
            <p className="text-xl font-semibold">Kuih Kak Ros</p>
            <p>kak nak 2 kotak seri muka sabtu ambik pagi</p>
            <p className="text-sm text-muted">Ambil Sabtu, pagi · 9:14</p>
          </div>
        </Section>

        <Section title="StatCard">
          <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <StatCard hero label={s("word.profit")} value="RM38.50" comparison="+RM6.20 vs Sabtu lepas" />
            <div className="grid grid-cols-3 gap-2 md:grid-cols-1">
              <StatCard label={s("word.revenue")} value="RM63" />
              <StatCard label={s("word.cost")} value="RM24.50" />
              <StatCard label={s("summary.orders")} value="2" comparison="+1" />
            </div>
          </div>
        </Section>

        <Section title="Field">
          <form className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama kedai" name="shop" defaultValue="Kuih Kak Ros" hint="Pelanggan nampak nama ini." />
            <Field label="Harga seri muka (RM)" name="price" inputMode="decimal" defaultValue="12.0O" error="Masukkan nombor, contoh 12.00" />
            <Field as="select" label="Hari ambil" name="day" defaultValue="sat">
              <option value="fri">Jumaat</option>
              <option value="sat">Sabtu</option>
            </Field>
            <Field as="textarea" label="Nota" name="note" placeholder="Contoh: tak pedas" />
          </form>
        </Section>

        <Section title="EmptyState">
          <div className="grid gap-3 md:grid-cols-2">
            <EmptyState
              icon="inbox"
              title={s("state.inbox_empty")}
              why={s("state.inbox_empty_hint")}
              actions={[<Button key="p">{s("action.paste")}</Button>]}
            />
            <EmptyState
              tone="alert"
              icon="warn"
              title={s("state.orders_error")}
              why={s("state.orders_error_hint")}
              actions={[<Button key="r" variant="secondary">{s("action.retry")}</Button>]}
            />
          </div>
        </Section>

        <Section title="Skeleton">
          <div className="grid gap-3 md:grid-cols-2">
            <Skeleton label={s("action.loading")} />
            <Skeleton label={s("action.loading")} lines={2} />
          </div>
        </Section>

        <Section title="SideNav" note="rail 600–1023 px · sidebar ≥1024 px · not wired into the shell yet">
          <div className="flex items-start gap-4 overflow-x-auto">
            <div className="shrink-0 overflow-hidden rounded-card border border-hairline">
              <SideNav variant="rail" current="tonight" lang={lang} badges={{ inbox: 3 }} />
            </div>
            <div className="shrink-0 overflow-hidden rounded-card border border-hairline">
              <SideNav
                variant="sidebar"
                current="inbox"
                lang={lang}
                badges={{ inbox: 3, orders: 1 }}
                header={
                  <div className="flex items-center gap-3">
                    <span className="theme-dark grid size-11 place-items-center rounded-control font-display text-xl font-semibold text-highlight">K</span>
                    <div className="min-w-0">
                      <p className="font-display text-xl font-semibold">Kuih Kak Ros</p>
                      <p className="text-sm text-muted">Shah Alam</p>
                    </div>
                  </div>
                }
              />
            </div>
          </div>
        </Section>

        <Section title="Icon">
          <div className="flex flex-wrap gap-3 text-text-2">
            {ICONS.map((n) => (
              <span key={n} title={n} className="grid size-11 place-items-center rounded-control border border-hairline bg-surface">
                <Icon name={n} />
              </span>
            ))}
          </div>
        </Section>
        <Section title={s("kit.draft")} note={s("kit.draft_note")}>
          <Card className="border-wait/55">
            <CardHead
              title="Aina"
              meta={s("word.simulator")}
              aside={<StatusChip kind="message" value="draft" lang={lang} />}
            />
            <Bubble>kak nak 2 kotak seri muka sabtu ambik pagi</Bubble>
            <div className="flex flex-wrap gap-2">
              <LabelChip label="order" lang={lang} selected />
            </div>
            <Bubble draft>Baik Aina! 2 kotak seri muka, RM24.00. Ambil Sabtu pagi ya.</Bubble>
            <p className="text-sm text-muted">{s("word.price_from_shop")}: RM12.00</p>
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2">
              <Button><Icon name="check" />{s("action.approve")}</Button>
              <Button variant="secondary"><Icon name="pen" />{s("action.edit")}</Button>
              <Button variant="quiet"><Icon name="x" />{s("action.discard")}</Button>
            </div>
          </Card>
        </Section>

        <Section title={s("kit.buttons")}>
          <div className="grid gap-3">
            <div className="flex flex-wrap gap-2">
              <Button>{s("action.save")}</Button>
              <Button variant="secondary">{s("action.edit")}</Button>
              <Button variant="quiet">{s("action.cancel")}</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled>{s("action.save")}</Button>
              <Button loading loadingText={s("action.saving")}>{s("action.save")}</Button>
            </div>
            <Button variant="secondary" block><Icon name="copy" />{s("action.share")}</Button>
          </div>
        </Section>

        <Section title={s("kit.status")} note={s("kit.status_note")}>
          <div className="grid gap-3">
            <Chips>{Order.shape.pay_status.options.map((v) => <StatusChip key={v} kind="pay" value={v} lang={lang} />)}</Chips>
            <Chips>{Order.shape.status.options.map((v) => <StatusChip key={v} kind="order" value={v} lang={lang} />)}</Chips>
            <Chips>{MessageStatus.options.map((v) => <StatusChip key={v} kind="message" value={v} lang={lang} />)}</Chips>
          </div>
        </Section>

        <Section title={s("kit.labels")}>
          <Chips>{Label.options.map((l, i) => <LabelChip key={l} label={l} lang={lang} selected={i === 0} />)}</Chips>
        </Section>

        <Section title={s("kit.change")}>
          <Card>
            <CardHead title="Aina" aside={<StatusChip kind="label" value="change" lang={lang} />} />
            <Bubble>eh tukar jadi 3 ye</Bubble>
            <BeforeAfter item="Seri muka" before={2} after={3} lang={lang} />
            <div className="grid grid-cols-2 gap-2">
              <Button><Icon name="check" />{s("action.apply")}</Button>
              <Button variant="quiet">{s("action.cancel")}</Button>
            </div>
          </Card>
        </Section>

        <Section title={s("kit.orders")}>
          <div className="grid gap-3">
            <Banner>{s("kit.full")}</Banner>
            <OrderSample lang={lang} name="Aina" when={s("kit.pickup_sat_am")} pay="unpaid" lines={[["Seri muka", 3, 36]]} />
            <OrderSample lang={lang} name="Mak Long" when={s("kit.pickup_sat_pm")} pay="paid" lines={[["Kuih lapis", 10, 15], ["Seri muka", 1, 12]]} />
            <Card className="opacity-80">
              <CardHead
                title={<span className="text-muted line-through">Kak Siti</span>}
                meta={<StatusChip kind="order" value="cancelled" lang={lang} />}
                aside={<Button variant="secondary">{s("action.undo")}</Button>}
              />
              <p className="flex justify-between text-muted line-through"><span>Seri muka × 2</span><span className="tabular-nums">RM24.00</span></p>
            </Card>
          </div>
        </Section>

        <Section title={s("kit.summary")}>
          <div className="grid gap-3">
            <Card>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2">
                <dt className="text-muted">{s("summary.orders")}</dt><dd className="text-right font-semibold tabular-nums">2</dd>
                <dt className="text-muted">{s("summary.money_in")}</dt><dd className="text-right font-semibold tabular-nums">RM27.00</dd>
                <dt className="text-muted">{s("summary.owed")}</dt><dd className="text-right font-semibold tabular-nums">RM36.00</dd>
                <dt className="text-muted">{s("summary.unanswered")}</dt><dd className="text-right font-semibold tabular-nums">1</dd>
              </dl>
              <div className="grid gap-1 border-t border-hairline pt-3">
                <p className="text-sm tabular-nums text-muted">
                  {s("word.revenue")} RM63.00 − {s("word.cost")} RM24.50
                </p>
                <p className="text-4xl leading-tight font-bold tracking-tight tabular-nums">RM38.50</p>
                <p className="text-sm text-muted">{s("word.profit")}</p>
              </div>
            </Card>
            <Card>
              <p className="font-semibold">{s("plan.make")}</p>
              <ul className="divide-y divide-hairline">
                {([[4, "seri muka"], [10, "kuih lapis"]] as const).map(([n, item]) => (
                  <li key={item} className="flex items-baseline gap-3 py-3">
                    <b className="min-w-[3ch] text-3xl tabular-nums">{n}</b>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </Section>

      </main>
    </>
  );
}

const SWATCHES = [
  ["canvas", "bg-canvas"], ["surface", "bg-surface"], ["raised", "bg-raised"], ["ink", "bg-text"],
  ["muted", "bg-muted"], ["pandan", "bg-primary"], ["chili", "bg-alert"], ["turmeric", "bg-highlight"],
] as const;

const ICONS: IconName[] = [
  "check", "x", "eye", "question", "warn", "hand", "swap", "arrow", "cart", "pen", "money",
  "frown", "copy", "moon", "inbox", "list", "shop", "clock", "pause", "camera", "dots",
];

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-hairline pt-10 pb-8">
      <h2 className="text-xl font-semibold">{title}</h2>
      {note ? <p className="mb-4 text-sm text-muted">{note}</p> : <div className="mb-4" />}
      {children}
    </section>
  );
}

function Chips({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function OrderSample({ lang, name, when, pay, lines }: {
  lang: Lang; name: string; when: string; pay: "unpaid" | "paid"; lines: [string, number, number][];
}) {
  const total = lines.reduce((sum, [, , rm]) => sum + rm, 0);
  return (
    <Card>
      <CardHead title={name} meta={when} aside={<StatusChip kind="pay" value={pay} lang={lang} />} />
      <ul className="grid gap-1">
        {lines.map(([item, qty, rm]) => (
          <li key={item} className="flex justify-between gap-3">
            <span>{item} × {qty}</span>
            <span className="tabular-nums">RM{rm.toFixed(2)}</span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between border-t border-hairline pt-3 font-bold tabular-nums">
        <span>{t(lang, "word.total")}</span>
        <span>RM{total.toFixed(2)}</span>
      </p>
    </Card>
  );
}
