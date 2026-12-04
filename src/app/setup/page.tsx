"use client";
// P12 Setup by chatting (F17): BM/EN first-run chat + price-list photo + live draft card. Nothing saved until Save.
import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { formatApiError, type ApiErrorBody } from "@/lib/demo";
import {
  emptyDraft,
  isDraftReady,
  toShopConfig,
  type SetupAiOutput,
  type SetupDraft,
  type TranscriptEntry,
} from "@/lib/setup";

type Lang = "ms" | "en";

const COPY = {
  ms: {
    title: "Sediakan kedai",
    subtitle: "Berbual sekejap — siap dalam 2 minit. Tiada apa disimpan sehingga anda tekan Simpan.",
    greeting:
      "Hai! Jom sediakan kedai anda. Apa nama kedai anda, dan anda buat ikut tempahan atau jual stok sedia ada? Anda juga boleh muat naik gambar senarai harga.",
    initialChips: ["Buat ikut tempahan", "Jual stok sedia ada"],
    placeholder: "Taip nama kedai, menu, harga, atau 3 contoh balasan anda…",
    photoLabel: "Gambar menu / senarai harga",
    send: "Hantar",
    sending: "Membaca…",
    cardTitle: "Kedai anda (draf)",
    notSaved: "Belum disimpan — tiada apa di pangkalan data lagi.",
    shopName: "Nama kedai",
    businessType: "Jenis perniagaan",
    madeToOrder: "Buat ikut tempahan",
    sellFromStock: "Jual stok sedia ada",
    unset: "Belum dipilih",
    items: "Item & harga",
    noItems: "Belum ada item. Taip senarai atau ambil gambar menu.",
    ingredients: "Bahan",
    tone: "Gaya balasan (3 contoh)",
    noTone: "Kongsi 3 contoh balasan WhatsApp anda dalam chat supaya draf berbunyi seperti anda.",
    leadTime: "Hari persiapan",
    save: "Simpan kedai",
    saving: "Menyimpan…",
    editLater: "Boleh ubah semua ini kemudian di Tetapan Kedai.",
    savedTitle: "Kedai berjaya disimpan!",
    openSettings: "Buka Tetapan Kedai",
    openDemo: "Cuba demo",
    showCard: "Lihat kad kedai",
    hideCard: "Tutup kad kedai",
    confirmItem: "Sahkan item",
    editItem: "Ubah item",
    removeItem: "Buang item",
    doneEdit: "Siap",
    backHome: "Laman utama",
    photoBadType: "Sila pilih fail gambar (JPG, PNG atau WebP).",
    photoTooBig: "Gambar terlalu besar (had 5 MB). Cuba gambar yang lebih kecil.",
    photoReadFail: "Tidak dapat membaca fail gambar. Cuba pilih semula.",
    missingPrefix: "Lengkapkan dulu:",
    missingName: "nama kedai",
    missingType: "jenis perniagaan",
    missingItems: "sekurang-kurangnya 1 item",
    aiFallbackHint: "Anda masih boleh isi kad kedai di sebelah terus dan tekan Simpan.",
  },
  en: {
    title: "Set up your shop",
    subtitle: "Quick chat — ready in ~2 minutes. Nothing is saved until you tap Save.",
    greeting:
      "Hi! Let's set up your shop. What's your shop name, and do you make to order or sell from stock? You can also upload a photo of your price list.",
    initialChips: ["Made to order", "Sell from stock"],
    placeholder: "Type shop name, items & prices, or 3 past replies…",
    photoLabel: "Snap menu / price list",
    send: "Send",
    sending: "Reading…",
    cardTitle: "Your shop (draft)",
    notSaved: "Not saved yet — nothing in the database until Save.",
    shopName: "Shop name",
    businessType: "Business type",
    madeToOrder: "Made to order",
    sellFromStock: "Sell from stock",
    unset: "Not set yet",
    items: "Items & prices",
    noItems: "No items yet. Type your menu or snap a price-list photo.",
    ingredients: "Ingredients",
    tone: "Reply tone (3 examples)",
    noTone: "Share 3 of your past WhatsApp replies in chat so drafts sound like you.",
    leadTime: "Lead time (days)",
    save: "Save shop",
    saving: "Saving…",
    editLater: "Edit later in Shop settings.",
    savedTitle: "Shop saved!",
    openSettings: "Open Shop settings",
    openDemo: "Try demo",
    showCard: "View shop card",
    hideCard: "Hide shop card",
    confirmItem: "Confirm item",
    editItem: "Edit item",
    removeItem: "Remove item",
    doneEdit: "Done",
    backHome: "Home",
    photoBadType: "Please choose an image file (JPG, PNG, or WebP).",
    photoTooBig: "Photo is too large (max 5 MB). Try a smaller photo.",
    photoReadFail: "Could not read that photo. Please try choosing it again.",
    missingPrefix: "Still needed to save:",
    missingName: "shop name",
    missingType: "business type",
    missingItems: "at least 1 item",
    aiFallbackHint: "You can still fill in your shop card directly and tap Save.",
  },
} as const;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read photo"));
    reader.readAsDataURL(file);
  });
}

export default function SetupPage() {
  const [lang, setLang] = useState<Lang>("ms");
  const c = COPY[lang];

  const [draft, setDraft] = useState<SetupDraft>(() => emptyDraft("ms"));
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([
    { role: "assistant", text: COPY.ms.greeting },
  ]);
  const [quickReplies, setQuickReplies] = useState<string[]>([...COPY.ms.initialChips]);
  const [input, setInput] = useState("");
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedShopId, setSavedShopId] = useState<string | null>(null);
  const [mobileCardOpen, setMobileCardOpen] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [confirmedItems, setConfirmedItems] = useState<Record<string, boolean>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const switchLang = (next: Lang) => {
    setLang(next);
    setDraft((d) => ({ ...d, language: next }));
    if (transcript.length === 1 && transcript[0].role === "assistant") {
      setTranscript([{ role: "assistant", text: COPY[next].greeting }]);
      setQuickReplies([...COPY[next].initialChips]);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const msgText = (textOverride ?? input).trim();
    const img = pendingImage?.dataUrl;
    if (!msgText && !img) return;
    if (busy) return;

    setError(null);
    setBusy(true);
    const userEntry: TranscriptEntry = {
      role: "user",
      text: msgText || (lang === "ms" ? "[Gambar senarai harga]" : "[Price-list photo]"),
      hasImage: Boolean(img),
    };
    const nextTranscript = [...transcript, userEntry];
    setTranscript(nextTranscript);
    if (!textOverride) setInput("");
    setPendingImage(null);

    try {
      let res: Response;
      try {
        res = await fetch("/api/setup/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            message: msgText,
            image: img,
            draft,
            transcript: nextTranscript,
          }),
        });
      } catch {
        setError(`${formatApiError(0, null, lang)} ${c.aiFallbackHint}`);
        return;
      }
      const json = (await res.json().catch(() => null)) as (SetupAiOutput & ApiErrorBody) | null;
      if (!res.ok || !json) {
        const msg = formatApiError(res.status, json, lang);
        const suffix = res.status === 402 || res.status === 503 || res.status === 429 ? ` ${c.aiFallbackHint}` : "";
        setError(`${msg}${suffix}`);
        return;
      }
      setDraft(json.draft);
      setTranscript((t) => [...t, { role: "assistant", text: json.reply }]);
      setQuickReplies(json.quick_replies ?? []);
    } finally {
      setBusy(false);
    }
  };

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError(c.photoBadType);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(c.photoTooBig);
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setPendingImage({ dataUrl, name: file.name });
    } catch {
      setError(c.photoReadFail);
    }
  };

  const handleSave = async () => {
    if (!isDraftReady(draft) || saving) return;
    setSaving(true);
    setError(null);
    try {
      const config = toShopConfig(draft);
      let res: Response;
      try {
        res = await fetch("/api/setup/save", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ draft: config, transcript }),
        });
      } catch {
        setError(formatApiError(0, null, lang));
        return;
      }
      const json = (await res.json().catch(() => null)) as ({ shopId?: string } & ApiErrorBody) | null;
      if (!res.ok || !json?.shopId) {
        setError(formatApiError(res.status, json, lang));
        return;
      }
      setSavedShopId(json.shopId);
    } finally {
      setSaving(false);
    }
  };

  const updateItem = (idx: number, patch: Partial<SetupDraft["items"][number]>) => {
    setDraft((d) => ({
      ...d,
      items: d.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
  };

  const removeItem = (idx: number) => {
    setDraft((d) => ({ ...d, items: d.items.filter((_, i) => i !== idx) }));
    if (editingIdx === idx) setEditingIdx(null);
  };

  const ready = isDraftReady(draft);
  const missingFields = [
    !draft.name.trim() ? c.missingName : null,
    !draft.business_type ? c.missingType : null,
    draft.items.filter((i) => i.name.trim()).length === 0 ? c.missingItems : null,
  ].filter(Boolean) as string[];

  const draftCard = (
    <Card className="h-fit">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{c.cardTitle}</h2>
          <p className="text-xs text-muted">{c.notSaved}</p>
        </div>
        <span className="rounded-full border border-hairline bg-raised px-2.5 py-0.5 text-xs text-muted">
          {draft.items.length} item
        </span>
      </div>

      <div className="grid gap-3 border-t border-hairline pt-3 text-sm">
        <label className="grid gap-1">
          <span className="text-xs text-muted">{c.shopName}</span>
          <input
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            placeholder={lang === "ms" ? "cth. Kuih Kak Ani" : "e.g. Kuih Kak Ani"}
            className="min-h-11 rounded-control border border-hairline bg-canvas px-3 py-2 text-text"
          />
        </label>

        <div className="grid gap-1">
          <span className="text-xs text-muted">{c.businessType}</span>
          <div className="grid grid-cols-2 gap-2">
            {(["made_to_order", "sell_from_stock"] as const).map((bt) => {
              const active = draft.business_type === bt;
              return (
                <button
                  key={bt}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, business_type: bt }))}
                  className={`min-h-11 rounded-control border px-3 py-2 text-left text-xs font-medium transition ${
                    active
                      ? "border-text bg-raised text-text"
                      : "border-hairline bg-canvas text-muted hover:text-text"
                  }`}
                >
                  {bt === "made_to_order" ? c.madeToOrder : c.sellFromStock}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted">{c.items}</span>
            <button
              type="button"
              onClick={() => {
                setDraft((d) => ({
                  ...d,
                  items: [
                    ...d.items,
                    {
                      name: lang === "ms" ? "Item baru" : "New item",
                      aliases: [],
                      unit: "unit",
                      price: 0,
                      unit_cost: null,
                      stock_qty: d.business_type === "sell_from_stock" ? 10 : null,
                      low_stock_at: d.business_type === "sell_from_stock" ? 2 : null,
                      daily_capacity: null,
                      recipe: [],
                    },
                  ],
                }));
                setEditingIdx(draft.items.length);
              }}
              className="text-xs font-medium text-change underline-offset-2 hover:underline"
            >
              + {lang === "ms" ? "Tambah" : "Add"}
            </button>
          </div>

          {draft.items.length === 0 ? (
            <p className="rounded-control border border-dashed border-hairline p-3 text-xs text-muted">{c.noItems}</p>
          ) : (
            <ul className="grid gap-2">
              {draft.items.map((item, idx) => {
                const isEditing = editingIdx === idx;
                const isOk = Boolean(confirmedItems[item.name]);
                return (
                  <li
                    key={`${item.name}-${idx}`}
                    className="rounded-control border border-hairline bg-canvas p-2.5"
                  >
                    {isEditing ? (
                      <div className="grid gap-2">
                        <input
                          aria-label="Item name"
                          value={item.name}
                          onChange={(e) => updateItem(idx, { name: e.target.value })}
                          className="rounded-control border border-hairline bg-surface px-2.5 py-1.5 text-sm"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            aria-label="Item price"
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.price}
                            onChange={(e) => updateItem(idx, { price: Math.max(0, Number(e.target.value) || 0) })}
                            className="rounded-control border border-hairline bg-surface px-2.5 py-1.5 text-sm"
                            placeholder="RM"
                          />
                          <input
                            aria-label="Item unit"
                            value={item.unit}
                            onChange={(e) => updateItem(idx, { unit: e.target.value || "unit" })}
                            className="rounded-control border border-hairline bg-surface px-2.5 py-1.5 text-sm"
                            placeholder="kotak / pcs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingIdx(null)}
                          className="justify-self-end rounded-control bg-raised px-3 py-1 text-xs font-medium text-text"
                        >
                          {c.doneEdit}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 truncate font-medium">
                            {isOk ? <Icon name="check" className="size-3.5 shrink-0 text-ok" /> : null}
                            <span className="truncate">{item.name}</span>
                          </p>
                          <p className="text-xs text-muted">
                            RM{item.price.toFixed(2)} / {item.unit}
                            {item.aliases.length ? ` · ${item.aliases.join(", ")}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={c.confirmItem}
                            onClick={() =>
                              setConfirmedItems((m) => ({ ...m, [item.name]: !m[item.name] }))
                            }
                            className={`flex size-10 cursor-pointer items-center justify-center rounded-control border border-hairline text-xs ${
                              isOk ? "bg-ok/20 text-ok" : "bg-surface text-muted hover:text-text"
                            }`}
                          >
                            <Icon name="check" className="size-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={c.editItem}
                            onClick={() => setEditingIdx(idx)}
                            className="flex size-10 cursor-pointer items-center justify-center rounded-control border border-hairline bg-surface text-xs text-muted hover:text-text"
                          >
                            <svg className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M13.5 3.5l3 3L7 16H4v-3l9.5-9.5z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            aria-label={c.removeItem}
                            onClick={() => removeItem(idx)}
                            className="flex size-10 cursor-pointer items-center justify-center rounded-control border border-hairline bg-surface text-xs text-bad hover:bg-bad/15"
                          >
                            <Icon name="x" className="size-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {draft.ingredients.length > 0 && (
          <div className="grid gap-1">
            <span className="text-xs text-muted">{c.ingredients}</span>
            <p className="text-xs text-text-2">
              {draft.ingredients.map((g) => `${g.name} (RM${g.cost_per_buy_unit}/${g.buy_unit})`).join(", ")}
            </p>
          </div>
        )}

        <div className="grid gap-1">
          <span className="text-xs text-muted">{c.tone}</span>
          {draft.tone_examples.length === 0 ? (
            <p className="text-xs text-muted">{c.noTone}</p>
          ) : (
            <ul className="grid gap-1">
              {draft.tone_examples.map((ex, i) => (
                <li key={i} className="rounded-control bg-raised px-2.5 py-1.5 text-xs text-text-2">
                  “{ex}”
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-muted">
          <span>{c.leadTime}</span>
          <span>{draft.lead_time_days}</span>
        </div>
      </div>

      {savedShopId ? (
        <div className="grid gap-2 rounded-control border border-ok/40 bg-ok/10 p-3 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-ok">
            <Icon name="check" className="size-4 shrink-0" />
            {c.savedTitle}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/shop?shop=${savedShopId}`}
              className="inline-flex min-h-11 items-center rounded-control bg-text px-4 text-sm font-semibold text-canvas"
            >
              {c.openSettings}
            </Link>
            <Link
              href="/demo"
              className="inline-flex min-h-11 items-center rounded-control border border-hairline bg-surface px-4 text-sm font-semibold text-text"
            >
              {c.openDemo}
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-2 border-t border-hairline pt-3">
          <Button block onClick={handleSave} disabled={!ready} loading={saving} loadingText={c.saving}>
            {c.save}
          </Button>
          {missingFields.length > 0 && (
            <p className="text-center text-xs text-muted">
              {c.missingPrefix} {missingFields.join(", ")}.
            </p>
          )}
          <p className="text-center text-xs text-muted">{c.editLater}</p>
        </div>
      )}
    </Card>
  );

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link href="/" className="text-xs text-muted hover:text-text">
              ← {c.backHome}
            </Link>
          </div>
          <h1 className="text-xl font-semibold">{c.title}</h1>
          <p className="text-sm text-muted">{c.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-control border border-hairline bg-surface p-0.5" role="group" aria-label="Language">
            {(["ms", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => switchLang(l)}
                className={`min-h-9 rounded-[8px] px-3 text-xs font-semibold ${
                  lang === l ? "bg-text text-canvas" : "text-muted hover:text-text"
                }`}
              >
                {l === "ms" ? "BM" : "EN"}
              </button>
            ))}
          </div>
          <Button
            variant="secondary"
            className="md:hidden"
            onClick={() => setMobileCardOpen((v) => !v)}
          >
            {mobileCardOpen ? c.hideCard : `${c.showCard} (${draft.items.length})`}
          </Button>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-control border border-bad/45 bg-bad/10 px-3.5 py-2.5 text-sm text-bad">
          <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 break-words">{error}</p>
        </div>
      )}

      {mobileCardOpen && <div className="md:hidden">{draftCard}</div>}

      <div className="grid flex-1 gap-4 md:grid-cols-[minmax(0,1fr)_380px]">
        {/* Chat column */}
        <section className="flex min-h-[60dvh] flex-col rounded-card border border-hairline bg-surface">
          <ol className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            {transcript.map((m, i) => (
              <li
                key={i}
                className={`max-w-[88%] rounded-card px-4 py-3 text-sm ${
                  m.role === "user"
                    ? "self-end rounded-br-sm border border-hairline bg-raised text-text"
                    : "self-start rounded-bl-sm bg-canvas text-text"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
              </li>
            ))}
            {busy && (
              <li className="self-start rounded-card bg-canvas px-4 py-3 text-sm text-muted">
                {c.sending}
              </li>
            )}
          </ol>

          {quickReplies.length > 0 && !busy && (
            <div className="flex flex-wrap gap-2 border-t border-hairline px-4 py-2.5">
              {quickReplies.map((qr) => (
                <button
                  key={qr}
                  type="button"
                  onClick={() => sendMessage(qr)}
                  className="min-h-10 rounded-full border border-hairline bg-canvas px-3.5 py-1.5 text-xs font-medium text-text hover:bg-raised"
                >
                  {qr}
                </button>
              ))}
            </div>
          )}

          {pendingImage && (
            <div className="flex items-center justify-between gap-2 border-t border-hairline bg-raised px-4 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pendingImage.dataUrl} alt="" className="size-10 rounded object-cover" />
                <span className="truncate text-text-2">{pendingImage.name}</span>
              </div>
              <button
                type="button"
                aria-label={c.removeItem}
                onClick={() => setPendingImage(null)}
                className="flex size-9 cursor-pointer items-center justify-center rounded-control text-bad hover:bg-bad/15"
              >
                <Icon name="x" className="size-4" />
              </button>
            </div>
          )}

          <form
            className="flex items-center gap-2 border-t border-hairline p-3"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                handlePhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label={c.photoLabel}
              title={c.photoLabel}
              disabled={busy}
              className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-control border border-hairline bg-canvas text-text hover:bg-raised disabled:opacity-45"
            >
              <svg className="size-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 7a2 2 0 0 1 2-2h1.5l1.2-1.5h4.6L13.5 5H15a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                <circle cx="10" cy="10.5" r="2.5" />
              </svg>
            </button>
            <label className="sr-only" htmlFor="setup-chat-input">
              {c.placeholder}
            </label>
            <input
              id="setup-chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy}
              placeholder={c.placeholder}
              className="min-h-11 min-w-0 flex-1 rounded-control border border-muted bg-canvas px-3 py-2 text-base text-text placeholder:text-muted sm:text-sm"
            />
            <Button type="submit" disabled={busy || (!input.trim() && !pendingImage)}>
              {c.send}
            </Button>
          </form>
        </section>

        {/* Live draft card (desktop) */}
        <aside className="hidden md:block">{draftCard}</aside>
      </div>
    </main>
  );
}
