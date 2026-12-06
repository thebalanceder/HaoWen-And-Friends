import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { buttonClass } from "@/components/Button";
import { BeforeAfter } from "@/components/ChangeCard";
import { Icon } from "@/components/Icon";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { LangToggle } from "@/components/LangToggle";
import { StatCard } from "@/components/StatCard";
import { StatusChip } from "@/components/StatusChip";
import { t, type Lang } from "@/lib/strings";

const copy = {
  ms: {
    headline: "Tempahan WhatsApp, dikira untuk malam ini.",
    sub: "Baca mesej pelanggan, kira bahan nak dimasak, dan sediakan draf balasan. Anda tekan baru hantar.",
    ctaDemo: "Cuba demo",
    ctaSetup: "Sediakan kedai",
    note: "Tanpa daftar. Anda dapat salinan peribadi dua kedai contoh selama 24 jam.",
    previewLabel: "Contoh aliran kerja KedaiAgent",
    previewShop: "Kuih Kak Ani",
    previewPickup: "Ambil Sabtu, pagi",
    previewDraft: "Baik Aina, dah tukar ke 3 kotak seri muka (RM36) untuk Sabtu pagi.",
    previewActions: ["Lulus", "Ubah", "Buang"],
    previewTonight: "Malam ini",
    previewBoxes: "kotak",
    previewProfit: "Untung malam ini",
    previewSplit: "Jualan RM380 · Kos RM66",
    enter: "Buka app",
    shopCta: "Buka dalam demo",
    howHeading: "Cara ia bantu waktu sibuk",
    steps: [
      {
        kind: "label" as const,
        value: "order" as const,
        title: "Masuk mesej tanpa tukar cara kerja",
        body: "Tampal chat WhatsApp, sambung Telegram, atau import CSV Google Form. Dalam app kedai, eksport chat dan tangkapan skrin pun boleh. Mesej pelanggan kekal dalam bahasa asal.",
      },
      {
        kind: "label" as const,
        value: "change" as const,
        title: "Ubah, batal, dan slip bayaran disemak terus",
        body: "Perubahan kuantiti ditunjuk sebelum dan selepas. Slip bayaran ditanda sepadan, jumlah berbeza, atau sudah digunakan.",
      },
      {
        kind: "message" as const,
        value: "draft" as const,
        title: "Pelan malam ini siap, anda luluskan balasan",
        body: "Harga sentiasa ikut tetapan kedai anda. Tiada mesej dihantar kepada pelanggan tanpa tekan anda.",
      },
    ],
    shopsHeading: "Dua kedai contoh sedia dalam demo",
    shopsSub: "Uji penghantaran mesej pelanggan palsu di sebelah kiri dan lihat papan pemuka berubah secara langsung.",
    shops: [
      {
        slug: "kuih-kak-ani",
        name: "Kuih Kak Ani",
        type: "Buat ikut tempahan",
        body: "Kira jumlah kotak untuk dimasak dan untung selepas kos bahan. Dalam app, ia juga buat senarai beli ikut stok pantri dan beri amaran bila had Sabtu penuh.",
        meta: "Masak dan Beli",
      },
      {
        slug: "bundle-ayu",
        name: "Bundle Ayu",
        type: "Jual stok sedia ada",
        body: "Kira barang untuk dibungkus dan untung selepas kos barang. Dalam app, ia juga jejak baki stok mengikut saiz serta warna dan senaraikan barang untuk tambah stok.",
        meta: "Stok dan Tambah stok",
      },
    ],
    footerHeading: "Cuba dulu sebelum sediakan kedai anda.",
    footerNote: "KedaiAgent tidak menghantar mesej tanpa kelulusan anda. Sentiasa semak aplikasi bank untuk sahkan bayaran.",
  },
  en: {
    headline: "WhatsApp orders, tallied for tonight.",
    sub: "Reads customer chats, totals what to make tonight, and drafts replies. You tap to send.",
    ctaDemo: "Try demo",
    ctaSetup: "Set up your shop",
    note: "No sign-up. You get your own private copy of two sample shops for 24 hours.",
    previewLabel: "Sample KedaiAgent order flow",
    previewShop: "Kuih Kak Ani",
    previewPickup: "Pickup Saturday, morning",
    previewDraft: "Baik Aina, dah tukar ke 3 kotak seri muka (RM36) untuk Sabtu pagi.",
    previewActions: ["Approve", "Edit", "Discard"],
    previewTonight: "Tonight",
    previewBoxes: "boxes",
    previewProfit: "Profit tonight",
    previewSplit: "Sales RM380 · Cost RM66",
    enter: "Open app",
    shopCta: "Open in demo",
    howHeading: "How a busy night stays sorted",
    steps: [
      {
        kind: "label" as const,
        value: "order" as const,
        title: "Bring chats in without changing how you sell",
        body: "Paste WhatsApp chats, connect Telegram, or import a Google Form CSV. In your shop app, a chat export or screenshot works too. Customer messages stay in their own words.",
      },
      {
        kind: "label" as const,
        value: "change" as const,
        title: "Changes, cancels, and transfer slips caught early",
        body: "Edits show before and after clearly. Transfer slips are checked as matched, different amount, or already used.",
      },
      {
        kind: "message" as const,
        value: "draft" as const,
        title: "Tonight's plan ready, replies wait for your tap",
        body: "Prices always come from your Shop settings. Nothing is sent to a customer until you approve it.",
      },
    ],
    shopsHeading: "Two sample shops ready in the demo",
    shopsSub: "Send simulated customer messages on the left and watch the seller workspace update live.",
    shops: [
      {
        slug: "kuih-kak-ani",
        name: "Kuih Kak Ani",
        type: "Made to order",
        body: "Totals boxes to make tonight and the profit after ingredient cost. In the app it also builds the shopping list from your pantry and flags when Saturday is full.",
        meta: "Make and Buy",
      },
      {
        slug: "bundle-ayu",
        name: "Bundle Ayu",
        type: "Sell from stock",
        body: "Counts what to pack and the profit after item cost. In the app it also tracks stock left by size and colour and flags items to restock.",
        meta: "Stock and Restock",
      },
    ],
    footerHeading: "Try it on sample chats before setting up your shop.",
    footerNote: "KedaiAgent never sends a message without your tap. Always check your bank app to confirm payment.",
  },
} as const satisfies Record<Lang, unknown>;

export default async function Home() {
  const lang = toLang((await cookies()).get(LANG_COOKIE)?.value);
  const c = copy[lang];

  return (
    <div className="min-h-dvh bg-canvas text-text">
      <header className="border-b border-hairline">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="inline-flex min-h-11 items-center">
            <Image src="/logo.png" alt="KedaiAgent" width={1059} height={231} priority className="h-8 w-auto" />
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            <Link href="/tonight" className={`${buttonClass("quiet")} px-3`}>
              {c.enter}
            </Link>
            <LangToggle lang={lang} label={t(lang, "word.language")} />
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-16 px-4 pb-16 sm:gap-24 sm:px-6 sm:pb-24 lg:px-8">
        {/* Hero: headline and actions, then the workbench artifact */}
        <section className="grid grid-cols-1 items-center gap-10 pt-10 sm:pt-16 lg:grid-cols-12 lg:gap-12 lg:pt-24">
          <div className="min-w-0 lg:col-span-5">
            <h1 className="text-4xl font-semibold text-text sm:text-5xl">{c.headline}</h1>
            <p className="mt-5 max-w-md text-lg text-muted">{c.sub}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/demo" className={buttonClass("primary")}>
                {c.ctaDemo}
                <Icon name="arrow" className="size-4" />
              </Link>
              <Link href="/setup" className={buttonClass("secondary")}>
                {c.ctaSetup}
              </Link>
            </div>
            <p className="mt-4 max-w-md text-sm text-muted">{c.note}</p>
          </div>

          <section aria-label={c.previewLabel} className="grid min-w-0 gap-4 lg:col-span-7">
            {/* Incoming order change */}
            <article className="grid gap-3 rounded-card border border-hairline bg-surface p-5 shadow-raised sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-semibold">Aina</span>
                  <span className="text-sm text-muted">{c.previewShop}</span>
                </div>
                <StatusChip kind="label" value="change" lang={lang} />
              </div>
              <p className="max-w-[92%] rounded-card rounded-bl-sm bg-raised px-4 py-3">
                &ldquo;eh kak tukar jadi 3 kotak seri muka ye, ambil sabtu pagi&rdquo;
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <BeforeAfter item="Seri muka" before={2} after={3} lang={lang} />
                <span className="text-sm text-muted">{c.previewPickup}</span>
              </div>
            </article>

            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard hero label={c.previewProfit} value="RM314" comparison={c.previewSplit} />
              <article className="grid content-start gap-2 rounded-card border border-hairline bg-surface p-5 shadow-raised">
                <p className="text-sm font-medium text-muted">{c.previewTonight}</p>
                {[
                  // 25 × RM12 + 8 × RM10 = RM380, the seed menu prices
                  ["Seri muka", 25],
                  ["Kuih lapis", 8],
                ].map(([item, n]) => (
                  <div key={item} className="flex items-baseline justify-between gap-3 border-t border-hairline pt-2 first-of-type:border-0">
                    <span className="font-semibold">{item}</span>
                    <span className="font-display text-2xl font-semibold tabular-nums">
                      {n} <span className="font-sans text-sm font-normal text-muted">{c.previewBoxes}</span>
                    </span>
                  </div>
                ))}
              </article>
            </div>

            {/* Draft reply waiting on approval */}
            <article className="grid gap-3 rounded-card border border-hairline bg-surface p-5 shadow-raised sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusChip kind="message" value="draft" lang={lang} />
                <span className="text-sm text-muted">{t(lang, "word.price_from_shop")}</span>
              </div>
              <p className="rounded-control border border-primary/25 bg-primary-soft px-4 py-3">{c.previewDraft}</p>
              <div className="flex flex-wrap items-center gap-2" aria-hidden="true">
                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-control bg-primary px-3.5 text-sm font-semibold text-on-primary">
                  <Icon name="check" className="size-4" />
                  {c.previewActions[0]}
                </span>
                <span className="inline-flex min-h-9 items-center rounded-control border border-hairline-2 bg-surface px-3.5 text-sm font-semibold">
                  {c.previewActions[1]}
                </span>
                <span className="inline-flex min-h-9 items-center px-3 text-sm font-semibold text-muted">
                  {c.previewActions[2]}
                </span>
              </div>
            </article>
          </section>
        </section>

        {/* How it works: three columns, the chip heads each one */}
        <section>
          <h2 className="max-w-2xl text-3xl font-semibold sm:text-4xl">{c.howHeading}</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {c.steps.map((step, i) => (
              <li key={step.title} className="grid content-start gap-3 rounded-card border border-hairline bg-surface p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  {step.kind === "label" ? (
                    <StatusChip kind="label" value={step.value} lang={lang} />
                  ) : (
                    <StatusChip kind="message" value={step.value} lang={lang} />
                  )}
                  <span className="font-display text-2xl font-semibold tabular-nums text-muted" aria-hidden="true">
                    {i + 1}
                  </span>
                </div>
                <h3 className="text-xl font-semibold">{step.title}</h3>
                <p className="text-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Two sample shops: each card opens the demo on that shop */}
        <section>
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold sm:text-4xl">{c.shopsHeading}</h2>
            <p className="mt-2 text-muted">{c.shopsSub}</p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            {c.shops.map((shop) => (
              <Link
                key={shop.slug}
                href={`/demo?shop=${shop.slug}`}
                className="group grid min-w-0 content-between gap-5 rounded-card border border-hairline bg-surface p-6 transition-colors duration-[120ms] hover:border-hairline-2"
              >
                <div className="grid gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-2xl font-semibold">{shop.name}</h3>
                    <span className="text-sm font-medium text-muted">{shop.type}</span>
                  </div>
                  <p className="text-muted">{shop.body}</p>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4 text-sm font-semibold">
                  <span className="min-w-0">{shop.meta}</span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-primary">
                    {c.shopCta}
                    <Icon name="arrow" className="size-4 transition-transform duration-[120ms] group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className="theme-dark">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
            <p className="font-display text-2xl font-semibold">{c.footerHeading}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/demo" className={buttonClass("primary")}>
                {c.ctaDemo}
              </Link>
              <Link href="/setup" className={buttonClass("secondary")}>
                {c.ctaSetup}
              </Link>
            </div>
          </div>
          <p className="text-sm text-muted">{c.footerNote}</p>
        </div>
      </footer>
    </div>
  );
}
