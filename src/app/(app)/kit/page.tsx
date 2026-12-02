import { cookies } from "next/headers";
import type { Metadata } from "next";
import { Label, MessageStatus, Order } from "@/lib/schemas";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { Button } from "@/components/Button";
import { Bubble, Card, CardHead } from "@/components/Card";
import { Banner, BeforeAfter } from "@/components/ChangeCard";
import { Icon } from "@/components/Icon";
import { LabelChip } from "@/components/LabelChip";
import { LangToggle } from "@/components/LangToggle";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { StatusChip } from "@/components/StatusChip";

export const metadata: Metadata = { title: "UI kit · KedaiAgent" };

// U0 Done-check page: every component at 375 px, no horizontal scroll. All data below is sample data.
export default async function KitPage() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const s = (k: StringKey) => t(lang, k);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas">
        <div className="mx-auto flex min-h-14 max-w-120 items-center justify-between gap-3 px-4">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight">{s("kit.title")}</h1>
            <p className="text-sm text-muted">{s("kit.sample")}</p>
          </div>
          <LangToggle lang={lang} label={s("word.language")} />
        </div>
      </header>

      <main className="mx-auto max-w-120 px-4">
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
            <p className="text-[0.8125rem] text-muted">{s("word.price_from_shop")}: RM12.00</p>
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

        <Section title={s("kit.states")}>
          <div className="grid gap-3">
            <Card aria-busy="true" aria-label={s("action.loading")}>
              {["w-3/5", "w-4/5", "w-2/5"].map((w) => (
                <span key={w} className={`block h-3.5 animate-pulse rounded-md bg-raised ${w}`} />
              ))}
            </Card>
            <Card>
              <p className="font-semibold">{s("state.inbox_empty")}</p>
              <p className="text-muted">{s("state.inbox_empty_hint")}</p>
              <Button block>{s("action.paste")}</Button>
            </Card>
            <Card role="alert" className="border-bad/50">
              <p className="font-semibold">{s("state.orders_error")}</p>
              <p className="text-sm text-muted">{s("state.orders_error_hint")}</p>
              <div><Button variant="secondary">{s("action.retry")}</Button></div>
            </Card>
          </div>
        </Section>
      </main>
    </>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-hairline pt-10 pb-6">
      <h2 className="text-lg font-semibold">{title}</h2>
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
