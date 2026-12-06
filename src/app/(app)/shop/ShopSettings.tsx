"use client";
// P12 Shop Settings (F16): edits the exact same ShopConfig schema that Setup by chatting produces.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, buttonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Skeleton";
import { formatApiError, type ApiErrorBody } from "@/lib/demo";
import { shrinkPhoto } from "@/lib/photo";
import type { ShopConfig } from "@/lib/schemas";
import type { Lang } from "@/lib/strings";
import { COPY } from "./copy";
import { ItemSheet } from "./ItemSheet";
import { TelegramCard } from "./TelegramCard";

type ShopSummary = { id: string; name: string; business_type: string; is_demo: boolean };
type ConfigResponse = { shopId: string | null; config: ShopConfig | null; shops: ShopSummary[] };
type ListKey = "items" | "ingredients" | "tone_examples";
type Removed = { [K in ListKey]: { key: K; index: number; value: ShopConfig[K][number]; label: string } }[ListKey];

const UNDO_MS = 8000;

function Chevron() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

export function ShopSettings({ lang }: { lang: Lang }) {
  const [shops, setShops] = useState<ShopSummary[]>([]);
  const [shopId, setShopId] = useState<string | null>(null);
  const [config, setConfig] = useState<ShopConfig | null>(null);
  const [savedJson, setSavedJson] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [bot, setBot] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Record<string, string>>({});

  const load = useCallback(async (lang: Lang, id?: string | null) => {
    setLoading(true);
    setError(null);
    setSavedMsg(null);
    setRemoved(null);
    setEditing(null);
    try {
      const url = id ? `/api/setup/config?shop=${encodeURIComponent(id)}` : "/api/setup/config";
      let res: Response;
      try {
        res = await fetch(url);
      } catch {
        setError(formatApiError(0, null, lang));
        return;
      }
      const json = (await res.json().catch(() => null)) as (ConfigResponse & ApiErrorBody) | null;
      if (!res.ok || !json) {
        setError(formatApiError(res.status, json, lang));
        return;
      }
      setShops(json.shops ?? []);
      setShopId(json.shopId ?? null);
      setConfig(json.config ?? null);
      setSavedJson(json.config ? JSON.stringify(json.config) : null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("shop");
    load(lang, param);
    // Mount only: flipping BM/EN must not reload and drop unsaved edits.
  }, [load]);

  useEffect(() => {
    if (!shopId) return;
    fetch(`/api/items/photo?shop=${encodeURIComponent(shopId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ photos: Record<string, string> }>) : { photos: {} }))
      .then((j) => setPhotos(j.photos))
      .catch(() => setPhotos({}));
  }, [shopId]);

  /** Upload (shrunk to 800 px) or remove an item's photo right away; it is not part of Save. Throws on failure. */
  const setPhoto = async (name: string, file: File | null) => {
    const image = file ? await shrinkPhoto(file, 800) : null;
    const res = await fetch("/api/items/photo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shopId, item: name, image }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const { url } = (await res.json()) as { url: string | null };
    setPhotos((p) => {
      const next = { ...p };
      if (url) next[name] = url;
      else delete next[name];
      return next;
    });
  };

  useEffect(() => {
    fetch("/api/telegram/bot")
      .then((r) => r.json() as Promise<{ username: string | null }>)
      .then((j) => setBot(j.username))
      .catch(() => setBot(null));
  }, []);

  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [removed]);

  const c = COPY[lang];

  const handleSave = async () => {
    if (!shopId || !config || saving) return;
    setError(null);
    setSavedMsg(null);

    if (!config.name.trim()) return setError(c.errNameRequired);
    if (config.items.length === 0) return setError(c.errItemsRequired);
    if (config.items.some((it) => !it.name.trim())) return setError(c.errItemNameMissing);

    setSaving(true);
    setRemoved(null);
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
      setSavedJson(JSON.stringify(json.config));
      setSavedMsg(c.saved);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-6">
        <Skeleton label={c.loading} lines={2} />
        <Skeleton label={c.loading} lines={4} />
      </main>
    );
  }

  if (!config || !shopId) {
    return (
      <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-6">
        <PageHeader title={c.title} />
        {error ? (
          <EmptyState
            tone="alert"
            icon="warn"
            title={c.loadFailedTitle}
            why={error}
            actions={[
              <Button key="retry" variant="secondary" onClick={() => load(lang, shopId)}>
                {c.retry}
              </Button>,
            ]}
          />
        ) : (
          <EmptyState
            icon="shop"
            title={c.noShopTitle}
            why={c.noShopHint}
            actions={[
              <Link key="setup" href="/setup" className={buttonClass("primary")}>
                {c.runSetupFirst}
              </Link>,
            ]}
          />
        )}
      </main>
    );
  }

  const dirty = JSON.stringify(config) !== savedJson;
  const stockMode = config.business_type === "sell_from_stock";

  const edit = (patch: Partial<ShopConfig>) => {
    setSavedMsg(null);
    setConfig((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateItem = (idx: number, patch: Partial<ShopConfig["items"][number]>) => {
    setSavedMsg(null);
    setConfig((prev) =>
      prev ? { ...prev, items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) } : prev,
    );
  };

  const updateIngredient = (idx: number, patch: Partial<ShopConfig["ingredients"][number]>) => {
    setSavedMsg(null);
    setConfig((prev) =>
      prev ? { ...prev, ingredients: prev.ingredients.map((g, i) => (i === idx ? { ...g, ...patch } : g)) } : prev,
    );
  };

  // Removing never asks; it shows an Undo in the save bar instead.
  const remove = (key: ListKey, index: number, label: string) => {
    const value = config[key][index];
    setEditing(null);
    setSavedMsg(null);
    setRemoved({ key, index, value, label } as Removed);
    setConfig({ ...config, [key]: config[key].filter((_, i) => i !== index) });
  };

  const undo = () => {
    if (!removed) return;
    setConfig((prev) => {
      if (!prev) return prev;
      const list: unknown[] = [...prev[removed.key]];
      list.splice(Math.min(removed.index, list.length), 0, removed.value);
      return { ...prev, [removed.key]: list } as ShopConfig;
    });
    setRemoved(null);
  };

  const addItem = () => {
    edit({
      items: [
        ...config.items,
        {
          name: "",
          aliases: [],
          unit: "unit",
          price: 0,
          unit_cost: null,
          stock_qty: stockMode ? 0 : null,
          low_stock_at: stockMode ? 2 : null,
          daily_capacity: null,
          recipe: [],
        },
      ],
    });
    setEditing(config.items.length);
  };

  const editingItem = editing != null ? config.items[editing] : undefined;

  return (
    <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-6">
      <PageHeader
        title={c.title}
        subtitle={c.subtitle}
        actions={
          <Link href="/setup" className={buttonClass("secondary")}>
            {c.runSetup}
          </Link>
        }
      />

      {shops.length > 1 && (
        <Field as="select" label={c.shopSelect} value={shopId} onChange={(e) => load(lang, e.target.value)}>
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} {s.is_demo ? "(demo)" : ""}
            </option>
          ))}
        </Field>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-control border border-alert bg-alert-soft px-3.5 py-2.5 text-sm text-bad">
          <Icon name="warn" className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 break-words">{error}</p>
        </div>
      )}

      {/* Shop basics */}
      <Card>
        <h2 className="text-xl font-semibold">{c.basics}</h2>
        <Field label={c.name} value={config.name} onChange={(e) => edit({ name: e.target.value })} />
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <Field
            as="select"
            label={c.businessType}
            value={config.business_type}
            onChange={(e) => edit({ business_type: e.target.value as ShopConfig["business_type"] })}
          >
            <option value="made_to_order">{c.madeToOrder}</option>
            <option value="sell_from_stock">{c.sellFromStock}</option>
          </Field>
          <Field
            as="select"
            label={c.language}
            value={config.language}
            onChange={(e) => edit({ language: e.target.value as ShopConfig["language"] })}
          >
            <option value="ms">Bahasa Melayu (BM)</option>
            <option value="en">English (EN)</option>
          </Field>
          <Field
            label={c.leadTime}
            type="number"
            inputMode="numeric"
            min={0}
            value={config.lead_time_days}
            className="tabular-nums"
            onChange={(e) => edit({ lead_time_days: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
          />
          <Field
            label={c.unanswered}
            type="number"
            inputMode="numeric"
            min={1}
            value={config.unanswered_hours}
            className="tabular-nums"
            onChange={(e) => edit({ unanswered_hours: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })}
          />
        </div>
      </Card>

      {/* Telegram: the shop's own bot, or the shared bot's link; plus the bot texts */}
      <TelegramCard shopId={shopId} sharedBot={bot} c={c} />

      {/* Items: collapsed rows, each opens the edit sheet */}
      <Card className="p-0!">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{c.items}</h2>
            <p className="text-sm text-muted">{c.itemsHint}</p>
          </div>
          <Button variant="secondary" onClick={addItem}>
            {c.addItem}
          </Button>
        </div>
        {config.items.length === 0 ? (
          <p className="px-4 pb-4 text-muted">{c.noItems}</p>
        ) : (
          <ul className="divide-y divide-hairline border-t border-hairline">
            {config.items.map((item, idx) => {
              const low =
                stockMode && item.stock_qty != null && item.low_stock_at != null && item.stock_qty <= item.low_stock_at;
              const side = stockMode
                ? item.stock_qty != null
                  ? c.stockLeft(item.stock_qty)
                  : null
                : item.daily_capacity != null
                  ? c.perDay(item.daily_capacity)
                  : null;
              return (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => setEditing(idx)}
                    className="flex min-h-15 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors duration-[120ms] hover:bg-raised"
                  >
                    {photos[item.name.trim()] && (
                      // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed Storage link
                      <img src={photos[item.name.trim()]} alt="" className="size-11 shrink-0 rounded-control object-cover" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-semibold ${item.name.trim() ? "" : "text-bad"}`}>
                        {item.name.trim() || c.unnamedItem}
                      </span>
                      <span className="block truncate text-sm text-muted tabular-nums">
                        RM{item.price.toFixed(2)} / {item.unit || "unit"}
                        {!stockMode && item.recipe.length > 0 ? ` · ${c.recipeCount(item.recipe.length)}` : ""}
                      </span>
                    </span>
                    {side && (
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums ${
                          low ? "bg-alert-soft text-bad" : "bg-sunken text-text-2"
                        }`}
                      >
                        {side}
                      </span>
                    )}
                    <Chevron />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Ingredients & pantry (made_to_order) */}
      {!stockMode && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">{c.ingredients}</h2>
            <Button
              variant="secondary"
              onClick={() =>
                edit({
                  ingredients: [...config.ingredients, { name: "", buy_unit: "pek", cost_per_buy_unit: 0, in_pantry: 0 }],
                })
              }
            >
              {c.addIngredient}
            </Button>
          </div>
          <div className="grid gap-3">
            {config.ingredients.map((g, idx) => (
              <div key={idx} className="grid gap-3 rounded-control border border-hairline bg-canvas p-3">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Field label={c.ingName} value={g.name} onChange={(e) => updateIngredient(idx, { name: e.target.value })} />
                  </div>
                  <button
                    type="button"
                    aria-label={`${c.remove} ${g.name || c.ingName}`}
                    onClick={() => remove("ingredients", idx, g.name.trim() || c.ingName)}
                    className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-control text-bad hover:bg-alert-soft"
                  >
                    <Icon name="x" className="size-5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">
                  <div className="col-span-2 sm:col-span-1">
                    <Field label={c.buyUnit} value={g.buy_unit} onChange={(e) => updateIngredient(idx, { buy_unit: e.target.value })} />
                  </div>
                  <Field
                    label={c.buyCost}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.5"
                    value={g.cost_per_buy_unit}
                    className="tabular-nums"
                    onChange={(e) => updateIngredient(idx, { cost_per_buy_unit: Math.max(0, Number(e.target.value) || 0) })}
                  />
                  <Field
                    label={c.pantry}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.25"
                    value={g.in_pantry}
                    className="tabular-nums"
                    onChange={(e) => updateIngredient(idx, { in_pantry: Math.max(0, Number(e.target.value) || 0) })}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Reply tone */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">{c.tone}</h2>
            <p className="text-sm text-muted">{c.toneHint}</p>
          </div>
          {config.tone_examples.length < 5 && (
            <Button variant="secondary" onClick={() => edit({ tone_examples: [...config.tone_examples, ""] })}>
              {c.addTone}
            </Button>
          )}
        </div>
        {config.tone_examples.map((ex, idx) => (
          <div key={idx} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field
                label={c.toneExample(idx + 1)}
                value={ex}
                onChange={(e) => edit({ tone_examples: config.tone_examples.map((t, i) => (i === idx ? e.target.value : t)) })}
              />
            </div>
            <button
              type="button"
              aria-label={`${c.remove} ${c.toneExample(idx + 1)}`}
              onClick={() => remove("tone_examples", idx, c.toneExample(idx + 1))}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-control text-bad hover:bg-alert-soft"
            >
              <Icon name="x" className="size-5" />
            </button>
          </div>
        ))}
      </Card>

      {/* Sticky save bar, sitting just above the fixed tab bar */}
      <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 min-[600px]:bottom-4 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-hairline bg-surface px-4 py-3 shadow-raised">
        <div role="status" className="min-w-0 flex-1 basis-48 text-sm">
          {removed ? (
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="min-w-0 truncate">{c.removed(removed.label)}</span>
              <button type="button" onClick={undo} className="min-h-11 cursor-pointer font-semibold text-primary underline underline-offset-3">
                {c.undo}
              </button>
            </span>
          ) : savedMsg ? (
            <span className="flex items-start gap-2 text-ok">
              <Icon name="check" className="mt-0.5 size-4 shrink-0" />
              {savedMsg}
            </span>
          ) : (
            <span className={dirty ? "font-semibold text-text" : "text-muted"}>{dirty ? c.unsaved : c.upToDate}</span>
          )}
        </div>
        <Button onClick={handleSave} loading={saving} loadingText={c.saving} disabled={!dirty && !saving} className="shrink-0">
          {c.save}
        </Button>
      </div>

      {editingItem && editing != null && (
        <ItemSheet
          key={editing}
          item={editingItem}
          config={config}
          c={c}
          onChange={(patch) => updateItem(editing, patch)}
          onRemove={() => remove("items", editing, editingItem.name.trim() || c.unnamedItem)}
          photo={photos[editingItem.name.trim()]}
          saved={!!savedJson && (JSON.parse(savedJson) as ShopConfig).items.some((i) => i.name === editingItem.name.trim())}
          onPhoto={(file) => setPhoto(editingItem.name.trim(), file)}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  );
}
