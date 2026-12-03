"use client";
// P12 Shop Settings (F16): edits the exact same ShopConfig schema that Setup by chatting produces.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { formatApiError, type ApiErrorBody } from "@/lib/demo";
import type { ShopConfig } from "@/lib/schemas";

type ShopSummary = { id: string; name: string; business_type: string; is_demo: boolean };
type ConfigResponse = { shopId: string | null; config: ShopConfig | null; shops: ShopSummary[] };

const COPY = {
  ms: {
    title: "Tetapan Kedai",
    subtitle: "Ubah menu, harga, resipi atau stok, dan gaya balasan. Perubahan terus muncul dalam pelan Malam ini.",
    runSetup: "Jalankan chat penyediaan",
    noShopTitle: "Belum ada kedai lagi",
    noShopHint: "Mulakan chat penyediaan 2 minit untuk bina kedai pertama anda.",
    shopSelect: "Kedai",
    basics: "Maklumat kedai",
    name: "Nama kedai",
    businessType: "Jenis perniagaan",
    madeToOrder: "Buat ikut tempahan",
    sellFromStock: "Jual stok sedia ada",
    language: "Bahasa UI",
    leadTime: "Hari persiapan",
    unanswered: "Amaran soalan belum jawab (jam)",
    items: "Item & harga",
    addItem: "+ Tambah item",
    itemName: "Nama item",
    aliases: "Nama lain / singkatan (pisahkan dengan koma)",
    unit: "Unit (kotak, pek, helai)",
    price: "Harga jual (RM)",
    unitCost: "Kos seunit (RM)",
    stockQty: "Stok tinggal",
    lowStock: "Amaran stok rendah",
    dailyCap: "Had harian (pilihan)",
    recipe: "Resipi (seunit)",
    addRecipe: "+ Bahan resipi",
    ingredients: "Bahan & pantri",
    addIngredient: "+ Tambah bahan",
    ingName: "Nama bahan",
    buyUnit: "Unit beli (tin, kg, pek)",
    buyCost: "Kos seunit beli (RM)",
    pantry: "Ada di pantri",
    tone: "Gaya balasan (contoh balasan lepas)",
    addTone: "+ Tambah contoh",
    remove: "Buang",
    save: "Simpan tetapan",
    saving: "Menyimpan…",
    saved: "Disimpan! Perubahan terus dikira dalam pelan Malam ini.",
    loading: "Memuatkan tetapan kedai…",
    retry: "Cuba lagi",
    errNameRequired: "Sila isi nama kedai sebelum simpan.",
    errItemsRequired: "Tambah sekurang-kurangnya satu item dengan nama sebelum simpan.",
    errItemNameMissing: "Setiap item mesti ada nama. Isi atau buang item yang kosong.",
  },
  en: {
    title: "Shop settings",
    subtitle: "Edit menu, prices, recipes or stock, and reply tone. Edits show in Tonight's plan immediately.",
    runSetup: "Run setup chat again",
    noShopTitle: "No shop yet",
    noShopHint: "Start the 2-minute setup chat to create your first shop.",
    shopSelect: "Shop",
    basics: "Shop details",
    name: "Shop name",
    businessType: "Business type",
    madeToOrder: "Made to order",
    sellFromStock: "Sell from stock",
    language: "UI language",
    leadTime: "Lead time (days)",
    unanswered: "Unanswered question alert (hours)",
    items: "Items & prices",
    addItem: "+ Add item",
    itemName: "Item name",
    aliases: "Aliases (comma-separated)",
    unit: "Unit (kotak, pek, pcs)",
    price: "Selling price (RM)",
    unitCost: "Unit cost (RM)",
    stockQty: "Stock left",
    lowStock: "Low-stock alert at",
    dailyCap: "Daily capacity (optional)",
    recipe: "Recipe (per unit)",
    addRecipe: "+ Recipe ingredient",
    ingredients: "Ingredients & pantry",
    addIngredient: "+ Add ingredient",
    ingName: "Ingredient name",
    buyUnit: "Buy unit (tin, kg, pek)",
    buyCost: "Cost per buy unit (RM)",
    pantry: "In pantry",
    tone: "Reply tone (past reply examples)",
    addTone: "+ Add example",
    remove: "Remove",
    save: "Save settings",
    saving: "Saving…",
    saved: "Saved! Your edits now show in Tonight's plan.",
    loading: "Loading shop settings…",
    retry: "Try again",
    errNameRequired: "Please enter a shop name before saving.",
    errItemsRequired: "Add at least one named item before saving.",
    errItemNameMissing: "Every item needs a name. Fill in or remove any blank item.",
  },
} as const;

const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

export default function ShopSettingsPage() {
  const [shops, setShops] = useState<ShopSummary[]>([]);
  const [shopId, setShopId] = useState<string | null>(null);
  const [config, setConfig] = useState<ShopConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const load = useCallback(async (id?: string | null) => {
    setLoading(true);
    setError(null);
    setSavedMsg(null);
    try {
      const url = id ? `/api/setup/config?shop=${encodeURIComponent(id)}` : "/api/setup/config";
      let res: Response;
      try {
        res = await fetch(url);
      } catch {
        setError(formatApiError(0, null, "ms"));
        return;
      }
      const json = (await res.json().catch(() => null)) as (ConfigResponse & ApiErrorBody) | null;
      if (!res.ok || !json) {
        setError(formatApiError(res.status, json, "ms"));
        return;
      }
      setShops(json.shops ?? []);
      setShopId(json.shopId ?? null);
      setConfig(json.config ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("shop");
    load(param);
  }, [load]);

  const lang = config?.language === "en" ? "en" : "ms";
  const c = COPY[lang];

  const handleSave = async () => {
    if (!shopId || !config || saving) return;
    setError(null);
    setSavedMsg(null);

    if (!config.name.trim()) {
      setError(c.errNameRequired);
      return;
    }
    if (config.items.length === 0) {
      setError(c.errItemsRequired);
      return;
    }
    if (config.items.some((it) => !it.name.trim())) {
      setError(c.errItemNameMissing);
      return;
    }

    setSaving(true);
    try {
      const cleaned: ShopConfig = {
        ...config,
        name: config.name.trim(),
        tone_examples: config.tone_examples.map((t) => t.trim()).filter(Boolean),
        items: config.items.map((it) => ({
          ...it,
          name: it.name.trim(),
          unit: it.unit.trim() || "unit",
          aliases: it.aliases.map((a) => a.trim()).filter(Boolean),
          recipe: it.recipe.filter((r) => r.ingredient.trim() && r.qty_per_unit > 0),
        })),
        ingredients: config.ingredients
          .filter((g) => g.name.trim())
          .map((g) => ({ ...g, name: g.name.trim(), buy_unit: g.buy_unit.trim() || "unit" })),
      };
      let res: Response;
      try {
        res = await fetch("/api/setup/config", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ shopId, config: cleaned }),
        });
      } catch {
        setError(formatApiError(0, null, lang));
        return;
      }
      const json = (await res.json().catch(() => null)) as ({ config?: ShopConfig } & ApiErrorBody) | null;
      if (!res.ok || !json?.config) {
        setError(formatApiError(res.status, json, lang));
        return;
      }
      setConfig(json.config);
      setSavedMsg(COPY[json.config.language === "en" ? "en" : "ms"].saved);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl p-4">
        <p className="text-sm text-muted">{c.loading}</p>
      </main>
    );
  }

  if (!config || !shopId) {
    return (
      <main className="mx-auto grid max-w-2xl gap-4 p-4">
        <h1 className="text-xl font-semibold">{c.title}</h1>
        {error && (
          <Card role="alert" className="border-bad/50 bg-bad/10">
            <div className="flex items-start gap-2.5 text-sm text-bad">
              <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
              <p className="min-w-0 break-words">{error}</p>
            </div>
            <div>
              <Button variant="secondary" onClick={() => load(shopId)}>
                {c.retry}
              </Button>
            </div>
          </Card>
        )}
        <Card>
          <p className="font-semibold">{c.noShopTitle}</p>
          <p className="text-sm text-muted">{c.noShopHint}</p>
          <Link
            href="/setup"
            className="inline-flex min-h-11 items-center justify-center rounded-control bg-text px-4 text-sm font-semibold text-canvas"
          >
            {c.runSetup}
          </Link>
        </Card>
      </main>
    );
  }

  const updateItem = (idx: number, patch: Partial<ShopConfig["items"][number]>) => {
    setConfig((prev) =>
      prev
        ? { ...prev, items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) }
        : prev,
    );
  };

  const updateIngredient = (idx: number, patch: Partial<ShopConfig["ingredients"][number]>) => {
    setConfig((prev) =>
      prev
        ? { ...prev, ingredients: prev.ingredients.map((g, i) => (i === idx ? { ...g, ...patch } : g)) }
        : prev,
    );
  };

  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{c.title}</h1>
          <p className="text-sm text-muted">{c.subtitle}</p>
        </div>
        <Link
          href="/setup"
          className="inline-flex min-h-11 items-center rounded-control border border-hairline bg-surface px-3.5 text-sm font-semibold text-text hover:bg-raised"
        >
          {c.runSetup}
        </Link>
      </header>

      {shops.length > 1 && (
        <label className="grid gap-1 text-sm">
          <span className="text-xs text-muted">{c.shopSelect}</span>
          <select
            value={shopId}
            onChange={(e) => load(e.target.value)}
            className="min-h-11 rounded-control border border-hairline bg-surface px-3 py-2 text-text"
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.is_demo ? "(demo)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-control border border-bad/45 bg-bad/10 px-3.5 py-2.5 text-sm text-bad">
          <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 break-words">{error}</p>
        </div>
      )}
      {savedMsg && (
        <div role="status" className="flex items-start gap-2.5 rounded-control border border-ok/45 bg-ok/10 px-3.5 py-2.5 text-sm text-ok">
          <Icon name="check" className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 break-words">{savedMsg}</p>
        </div>
      )}

      {/* Shop basics */}
      <Card>
        <h2 className="font-semibold">{c.basics}</h2>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1">
            <span className="text-xs text-muted">{c.name}</span>
            <input
              value={config.name}
              onChange={(e) => setConfig({ ...config, name: e.target.value })}
              className="min-h-11 rounded-control border border-hairline bg-canvas px-3 py-2"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="text-xs text-muted">{c.businessType}</span>
              <select
                value={config.business_type}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    business_type: e.target.value as ShopConfig["business_type"],
                  })
                }
                className="min-h-11 rounded-control border border-hairline bg-canvas px-3 py-2"
              >
                <option value="made_to_order">{c.madeToOrder}</option>
                <option value="sell_from_stock">{c.sellFromStock}</option>
              </select>
            </label>

            <label className="grid gap-1">
              <span className="text-xs text-muted">{c.language}</span>
              <select
                value={config.language}
                onChange={(e) => setConfig({ ...config, language: e.target.value as "ms" | "en" })}
                className="min-h-11 rounded-control border border-hairline bg-canvas px-3 py-2"
              >
                <option value="ms">Bahasa Melayu (BM)</option>
                <option value="en">English (EN)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="text-xs text-muted">{c.leadTime}</span>
              <input
                type="number"
                min={0}
                value={config.lead_time_days}
                onChange={(e) =>
                  setConfig({ ...config, lead_time_days: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })
                }
                className="min-h-11 rounded-control border border-hairline bg-canvas px-3 py-2"
              />
            </label>

            <label className="grid gap-1">
              <span className="text-xs text-muted">{c.unanswered}</span>
              <input
                type="number"
                min={1}
                value={config.unanswered_hours}
                onChange={(e) =>
                  setConfig({ ...config, unanswered_hours: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })
                }
                className="min-h-11 rounded-control border border-hairline bg-canvas px-3 py-2"
              />
            </label>
          </div>
        </div>
      </Card>

      {/* Items */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">{c.items}</h2>
          <Button
            variant="secondary"
            onClick={() =>
              setConfig({
                ...config,
                items: [
                  ...config.items,
                  {
                    name: "",
                    aliases: [],
                    unit: "unit",
                    price: 0,
                    unit_cost: null,
                    stock_qty: config.business_type === "sell_from_stock" ? 0 : null,
                    low_stock_at: config.business_type === "sell_from_stock" ? 2 : null,
                    daily_capacity: null,
                    recipe: [],
                  },
                ],
              })
            }
          >
            {c.addItem}
          </Button>
        </div>

        <div className="grid gap-3">
          {config.items.map((item, idx) => (
            <div key={idx} className="grid gap-2.5 rounded-control border border-hairline bg-canvas p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <input
                  aria-label={c.itemName}
                  placeholder={c.itemName}
                  value={item.name}
                  onChange={(e) => updateItem(idx, { name: e.target.value })}
                  className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-surface px-3 py-2 font-medium"
                />
                <button
                  type="button"
                  onClick={() =>
                    setConfig({ ...config, items: config.items.filter((_, i) => i !== idx) })
                  }
                  className="min-h-11 rounded-control border border-hairline px-3 text-xs text-bad hover:bg-bad/15"
                >
                  {c.remove}
                </button>
              </div>

              <label className="grid gap-1">
                <span className="text-xs text-muted">{c.aliases}</span>
                <input
                  value={item.aliases.join(", ")}
                  onChange={(e) =>
                    updateItem(idx, {
                      aliases: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="min-h-10 rounded-control border border-hairline bg-surface px-3 py-1.5 text-xs"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <label className="grid gap-1">
                  <span className="text-xs text-muted">{c.price}</span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={item.price}
                    onChange={(e) => updateItem(idx, { price: Math.max(0, Number(e.target.value) || 0) })}
                    className="min-h-10 rounded-control border border-hairline bg-surface px-3 py-1.5"
                  />
                </label>

                <label className="grid gap-1">
                  <span className="text-xs text-muted">{c.unit}</span>
                  <input
                    value={item.unit}
                    onChange={(e) => updateItem(idx, { unit: e.target.value })}
                    className="min-h-10 rounded-control border border-hairline bg-surface px-3 py-1.5"
                  />
                </label>

                {config.business_type === "made_to_order" ? (
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">{c.dailyCap}</span>
                    <input
                      type="number"
                      min={1}
                      value={item.daily_capacity ?? ""}
                      onChange={(e) => {
                        const n = numOrNull(e.target.value);
                        updateItem(idx, { daily_capacity: n && n > 0 ? Math.trunc(n) : null });
                      }}
                      className="min-h-10 rounded-control border border-hairline bg-surface px-3 py-1.5"
                    />
                  </label>
                ) : (
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">{c.unitCost}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={item.unit_cost ?? ""}
                      onChange={(e) => {
                        const n = numOrNull(e.target.value);
                        updateItem(idx, { unit_cost: n != null && n >= 0 ? n : null });
                      }}
                      className="min-h-10 rounded-control border border-hairline bg-surface px-3 py-1.5"
                    />
                  </label>
                )}
              </div>

              {config.business_type === "sell_from_stock" && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">{c.stockQty}</span>
                    <input
                      type="number"
                      min={0}
                      value={item.stock_qty ?? 0}
                      onChange={(e) =>
                        updateItem(idx, { stock_qty: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })
                      }
                      className="min-h-10 rounded-control border border-hairline bg-surface px-3 py-1.5"
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs text-muted">{c.lowStock}</span>
                    <input
                      type="number"
                      min={0}
                      value={item.low_stock_at ?? ""}
                      onChange={(e) => {
                        const n = numOrNull(e.target.value);
                        updateItem(idx, { low_stock_at: n != null && n >= 0 ? Math.trunc(n) : null });
                      }}
                      className="min-h-10 rounded-control border border-hairline bg-surface px-3 py-1.5"
                    />
                  </label>
                </div>
              )}

              {config.business_type === "made_to_order" && config.ingredients.length > 0 && (
                <div className="grid gap-1.5 border-t border-hairline pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted">{c.recipe}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateItem(idx, {
                          recipe: [
                            ...item.recipe,
                            { ingredient: config.ingredients[0].name, qty_per_unit: 0.25 },
                          ],
                        })
                      }
                      className="text-xs font-medium text-change hover:underline"
                    >
                      {c.addRecipe}
                    </button>
                  </div>
                  {item.recipe.map((r, rIdx) => (
                    <div key={rIdx} className="flex items-center gap-2">
                      <select
                        value={r.ingredient}
                        onChange={(e) =>
                          updateItem(idx, {
                            recipe: item.recipe.map((line, li) =>
                              li === rIdx ? { ...line, ingredient: e.target.value } : line,
                            ),
                          })
                        }
                        className="min-h-10 min-w-0 flex-1 rounded-control border border-hairline bg-surface px-2.5 text-xs"
                      >
                        {config.ingredients.map((g) => (
                          <option key={g.name} value={g.name}>
                            {g.name} ({g.buy_unit})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0.01}
                        step="0.05"
                        value={r.qty_per_unit}
                        onChange={(e) =>
                          updateItem(idx, {
                            recipe: item.recipe.map((line, li) =>
                              li === rIdx ? { ...line, qty_per_unit: Math.max(0.01, Number(e.target.value) || 0.01) } : line,
                            ),
                          })
                        }
                        className="min-h-10 w-24 rounded-control border border-hairline bg-surface px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        aria-label={c.remove}
                        onClick={() =>
                          updateItem(idx, { recipe: item.recipe.filter((_, li) => li !== rIdx) })
                        }
                        className="flex min-h-11 min-w-10 cursor-pointer items-center justify-center rounded-control text-bad hover:bg-bad/15"
                      >
                        <Icon name="x" className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Ingredients & pantry (made_to_order) */}
      {config.business_type === "made_to_order" && (
        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">{c.ingredients}</h2>
            <Button
              variant="secondary"
              onClick={() =>
                setConfig({
                  ...config,
                  ingredients: [
                    ...config.ingredients,
                    { name: "", buy_unit: "pek", cost_per_buy_unit: 0, in_pantry: 0 },
                  ],
                })
              }
            >
              {c.addIngredient}
            </Button>
          </div>
          <div className="grid gap-3">
            {config.ingredients.map((g, idx) => (
              <div key={idx} className="grid gap-2 rounded-control border border-hairline bg-canvas p-3 text-sm">
                <div className="flex items-center gap-2">
                  <input
                    aria-label={c.ingName}
                    placeholder={c.ingName}
                    value={g.name}
                    onChange={(e) => updateIngredient(idx, { name: e.target.value })}
                    className="min-h-10 min-w-0 flex-1 rounded-control border border-hairline bg-surface px-3 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        ingredients: config.ingredients.filter((_, i) => i !== idx),
                      })
                    }
                    className="min-h-10 rounded-control border border-hairline px-3 text-xs text-bad hover:bg-bad/15"
                  >
                    {c.remove}
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">{c.buyUnit}</span>
                    <input
                      value={g.buy_unit}
                      onChange={(e) => updateIngredient(idx, { buy_unit: e.target.value })}
                      className="min-h-10 rounded-control border border-hairline bg-surface px-2.5 text-xs"
                    />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">{c.buyCost}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={g.cost_per_buy_unit}
                      onChange={(e) =>
                        updateIngredient(idx, { cost_per_buy_unit: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="min-h-10 rounded-control border border-hairline bg-surface px-2.5 text-xs"
                    />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">{c.pantry}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.25"
                      value={g.in_pantry}
                      onChange={(e) =>
                        updateIngredient(idx, { in_pantry: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="min-h-10 rounded-control border border-hairline bg-surface px-2.5 text-xs"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Reply tone */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">{c.tone}</h2>
          {config.tone_examples.length < 5 && (
            <Button
              variant="secondary"
              onClick={() => setConfig({ ...config, tone_examples: [...config.tone_examples, ""] })}
            >
              {c.addTone}
            </Button>
          )}
        </div>
        <div className="grid gap-2">
          {config.tone_examples.map((ex, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                value={ex}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    tone_examples: config.tone_examples.map((t, i) => (i === idx ? e.target.value : t)),
                  })
                }
                className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-canvas px-3 py-2 text-sm"
              />
              <button
                type="button"
                aria-label={c.remove}
                onClick={() =>
                  setConfig({
                    ...config,
                    tone_examples: config.tone_examples.filter((_, i) => i !== idx),
                  })
                }
                className="flex min-h-11 min-w-10 cursor-pointer items-center justify-center rounded-control text-bad hover:bg-bad/15"
              >
                <Icon name="x" className="size-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Button block onClick={handleSave} loading={saving} loadingText={c.saving}>
        {c.save}
      </Button>
    </main>
  );
}
