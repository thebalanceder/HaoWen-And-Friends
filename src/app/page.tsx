import Link from "next/link";
import { cookies } from "next/headers";
import { buttonClass } from "@/components/Button";
import { BeforeAfter } from "@/components/ChangeCard";
import { Icon } from "@/components/Icon";
import { LANG_COOKIE, toLang } from "@/components/lang";
import { LangToggle } from "@/components/LangToggle";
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
    previewProfit: "Untung",
    howHeading: "Cara ia bantu waktu sibuk",
    steps: [
      {
        kind: "label" as const,
        value: "order" as const,
        title: "Masuk mesej tanpa tukar cara kerja",
        body: "Tampal chat WhatsApp, muat naik eksport chat, tangkapan skrin, atau sambung Telegram. Mesej pelanggan kekal dalam bahasa asal.",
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
        name: "Kuih Kak Ani",
        type: "Buat ikut tempahan",
        body: "Kira jumlah kotak untuk dimasak, tolak stok pantri untuk senarai beli, dan beri amaran bila had Sabtu penuh.",
        meta: "Masak dan Beli",
      },
      {
        name: "Bundle Ayu",
        type: "Jual stok sedia ada",
        body: "Jejak stok ditempah dan baki mengikut saiz serta warna, dan senaraikan barang yang perlu ditambah stok.",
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
    previewProfit: "Profit",
    howHeading: "How a busy night stays sorted",
    steps: [
      {
        kind: "label" as const,
        value: "order" as const,
        title: "Bring chats in without changing how you sell",
        body: "Paste WhatsApp chats, upload a chat export, drop a screenshot, or connect Telegram. Customer messages stay in their own words.",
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
        name: "Kuih Kak Ani",
        type: "Made to order",
        body: "Totals boxes to make tonight, subtracts your pantry to build the shopping list, and flags when Saturday capacity is full.",
        meta: "Make and Buy",
      },
      {
        name: "Bundle Ayu",
        type: "Sell from stock",
        body: "Tracks reserved and remaining stock by size and colour, and flags low-stock items ready to restock.",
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
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight text-text"
          >
            <Icon name="moon" className="size-5 text-text" />
            <span>KedaiAgent</span>
          </Link>
          <LangToggle lang={lang} label={t(lang, "word.language")} />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Hero: above-the-fold headline, action, and live workbench artifact */}
        <section className="grid grid-cols-1 items-start gap-10 py-10 sm:py-14 lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-20">
          <div className="min-w-0 lg:col-span-5">
            <h1 className="min-w-0 break-words text-4xl font-bold leading-[1.08] tracking-tight text-text sm:text-5xl">
              {c.headline}
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-muted">
              {c.sub}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/demo" className={buttonClass("primary")}>
                {c.ctaDemo}
              </Link>
              <Link href="/setup" className={buttonClass("secondary")}>
                {c.ctaSetup}
              </Link>
            </div>
            <p className="mt-4 max-w-md text-sm text-muted">{c.note}</p>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <section
              aria-label={c.previewLabel}
              className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-surface"
            >
              {/* Row 1: Incoming order change */}
              <div className="space-y-3 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-semibold text-text">Aina</span>
                    <span className="text-sm text-muted">{c.previewShop}</span>
                  </div>
                  <StatusChip kind="label" value="change" lang={lang} />
                </div>
                <p className="text-base text-text">
                  &ldquo;eh kak tukar jadi 3 kotak seri muka ye, ambil sabtu pagi&rdquo;
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <BeforeAfter item="Seri muka" before={2} after={3} lang={lang} />
                  <span className="text-sm text-muted">{c.previewPickup}</span>
                </div>
              </div>

              {/* Row 2: Tonight's tally */}
              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 sm:p-6">
                <div className="min-w-0 space-y-2">
                  <p className="text-sm font-medium text-muted">{c.previewTonight}</p>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-base font-semibold text-text">Seri muka</span>
                    <span className="text-lg font-bold tabular-nums text-text">
                      40 <span className="text-sm font-normal text-muted">{c.previewBoxes}</span>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-base font-semibold text-text">Kuih lapis</span>
                    <span className="text-lg font-bold tabular-nums text-text">
                      18 <span className="text-sm font-normal text-muted">{c.previewBoxes}</span>
                    </span>
                  </div>
                </div>

                <div className="min-w-0 space-y-1 border-t border-hairline pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                  <p className="text-sm font-medium text-muted">{c.previewProfit}</p>
                  <p className="text-3xl font-bold tabular-nums tracking-tight text-ok">
                    RM 214
                  </p>
                  <p className="text-sm tabular-nums text-muted">
                    RM 380 &minus; RM 166
                  </p>
                </div>
              </div>

              {/* Row 3: Draft reply waiting on approval */}
              <div className="space-y-3 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusChip kind="message" value="draft" lang={lang} />
                  <span className="text-sm text-muted">{t(lang, "word.price_from_shop")}</span>
                </div>
                <p className="text-base text-text">{c.previewDraft}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1" aria-hidden="true">
                  <span className="inline-flex min-h-9 items-center rounded-control bg-text px-3.5 text-sm font-semibold text-canvas">
                    {c.previewActions[0]}
                  </span>
                  <span className="inline-flex min-h-9 items-center rounded-control border border-hairline bg-raised px-3.5 text-sm font-semibold text-text">
                    {c.previewActions[1]}
                  </span>
                  <span className="inline-flex min-h-9 items-center rounded-control px-3 text-sm font-semibold text-muted">
                    {c.previewActions[2]}
                  </span>
                </div>
              </div>
            </section>
          </div>
        </section>

        {/* How it works: 3 hairline-separated editorial rows */}
        <section className="py-16 lg:py-24">
          <h2 className="text-3xl font-bold tracking-tight text-text sm:text-4xl">
            {c.howHeading}
          </h2>
          <ol className="mt-6 divide-y divide-hairline border-y border-hairline">
            {c.steps.map((step) => (
              <li
                key={step.title}
                className="grid grid-cols-1 items-start gap-3 py-6 md:grid-cols-12 md:gap-6"
              >
                <div className="md:col-span-4">
                  {step.kind === "label" ? (
                    <StatusChip kind="label" value={step.value} lang={lang} />
                  ) : (
                    <StatusChip kind="message" value={step.value} lang={lang} />
                  )}
                </div>
                <div className="min-w-0 md:col-span-8">
                  <h3 className="text-lg font-semibold text-text">{step.title}</h3>
                  <p className="mt-1.5 max-w-2xl text-base text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Two sample shops in Try demo */}
        <section className="py-16 lg:py-24">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-text sm:text-4xl">
              {c.shopsHeading}
            </h2>
            <p className="mt-2 text-base text-muted">{c.shopsSub}</p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            {c.shops.map((shop) => (
              <article
                key={shop.name}
                className="flex min-w-0 flex-col justify-between gap-5 rounded-card border border-hairline bg-surface p-6"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-xl font-bold text-text">{shop.name}</h3>
                    <span className="text-sm font-medium text-muted">{shop.type}</span>
                  </div>
                  <p className="text-base text-muted">{shop.body}</p>
                </div>
                <p className="border-t border-hairline pt-4 text-sm font-medium text-text">
                  {shop.meta}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-8 border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <p className="text-lg font-semibold text-text">{c.footerHeading}</p>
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
