"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import type { ShopConfig } from "@/lib/schemas";
import type { Copy } from "./copy";

type Item = ShopConfig["items"][number];

const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

/** Edit one item in a native modal dialog: a bottom sheet on phones, a centred panel on wider screens. */
export function ItemSheet({
  item,
  config,
  c,
  onChange,
  onRemove,
  onClose,
  photo,
  saved,
  onPhoto,
}: {
  item: Item;
  config: ShopConfig;
  c: Copy;
  onChange: (patch: Partial<Item>) => void;
  onRemove: () => void;
  onClose: () => void;
  /** Signed link of the item's photo, if it has one. */
  photo?: string;
  /** The item is in the database already (photos attach to a saved item). */
  saved: boolean;
  onPhoto: (file: File | null) => Promise<void>;
}) {
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const changePhoto = async (file: File | null) => {
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      await onPhoto(file);
    } catch {
      setPhotoError(c.photoFailed);
    } finally {
      setPhotoBusy(false);
    }
  };
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    // No close() on cleanup: under StrictMode its async close event would shut the sheet right after opening.
    if (d && !d.open) d.showModal();
  }, []);

  const stock = config.business_type === "sell_from_stock";

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      aria-labelledby="item-sheet-title"
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-card border border-hairline bg-surface p-0 text-text shadow-raised backdrop:bg-text/40 sm:inset-0 sm:m-auto sm:h-fit sm:max-w-lg sm:rounded-card"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-hairline bg-surface px-4 py-3">
        <h2 id="item-sheet-title" className="min-w-0 truncate text-xl font-semibold">
          {item.name.trim() || c.editItem}
        </h2>
        <button
          type="button"
          aria-label={c.close}
          onClick={() => ref.current?.close()}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-control text-muted hover:bg-raised hover:text-text"
        >
          <Icon name="x" className="size-5" />
        </button>
      </div>

      <div className="grid gap-4 p-4">
        <Field label={c.itemName} value={item.name} autoFocus={!item.name} onChange={(e) => onChange({ name: e.target.value })} />
        <Field
          label={c.aliases}
          hint={c.aliasesHint}
          defaultValue={item.aliases.join(", ")}
          onChange={(e) =>
            onChange({
              aliases: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        />

        <div className="grid grid-cols-2 items-start gap-3">
          <Field
            label={c.price}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.5"
            value={item.price}
            className="tabular-nums"
            onChange={(e) => onChange({ price: Math.max(0, Number(e.target.value) || 0) })}
          />
          <Field label={c.unit} hint={c.unitHint} value={item.unit} onChange={(e) => onChange({ unit: e.target.value })} />
        </div>

        <div className="grid gap-2">
          <span className="text-base font-semibold">{c.photo}</span>
          {saved ? (
            <div className="flex flex-wrap items-center gap-3">
              {photo && (
                // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed Storage link
                <img src={photo} alt={item.name} className="size-20 rounded-control border border-hairline object-cover" />
              )}
              <label className={`inline-flex min-h-11 cursor-pointer items-center rounded-control border border-hairline px-3.5 font-semibold hover:bg-raised ${photoBusy ? "pointer-events-none opacity-60" : ""}`}>
                {photoBusy ? c.photoBusy : photo ? c.photoReplace : c.photoAdd}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={photoBusy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) changePhoto(f);
                  }}
                />
              </label>
              {photo && !photoBusy && (
                <Button variant="quiet" className="text-bad! hover:bg-alert-soft!" onClick={() => changePhoto(null)}>
                  {c.photoRemove}
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted">{c.photoSaveFirst}</p>
          )}
          <p className="text-sm text-muted">{c.photoHint}</p>
          {photoError && <p role="alert" className="text-sm text-bad">{photoError}</p>}
        </div>

        {stock ? (
          <div className="grid grid-cols-2 items-start gap-3">
            <Field
              label={c.stockQty}
              type="number"
              inputMode="numeric"
              min={0}
              value={item.stock_qty ?? 0}
              className="tabular-nums"
              onChange={(e) => onChange({ stock_qty: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
            />
            <Field
              label={c.lowStock}
              type="number"
              inputMode="numeric"
              min={0}
              value={item.low_stock_at ?? ""}
              className="tabular-nums"
              onChange={(e) => {
                const n = numOrNull(e.target.value);
                onChange({ low_stock_at: n != null && n >= 0 ? Math.trunc(n) : null });
              }}
            />
            <Field
              label={c.unitCost}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.5"
              value={item.unit_cost ?? ""}
              className="tabular-nums"
              onChange={(e) => {
                const n = numOrNull(e.target.value);
                onChange({ unit_cost: n != null && n >= 0 ? n : null });
              }}
            />
          </div>
        ) : (
          <Field
            label={c.dailyCap}
            hint={c.dailyCapHint}
            type="number"
            inputMode="numeric"
            min={1}
            value={item.daily_capacity ?? ""}
            className="tabular-nums"
            onChange={(e) => {
              const n = numOrNull(e.target.value);
              onChange({ daily_capacity: n && n > 0 ? Math.trunc(n) : null });
            }}
          />
        )}

        {!stock && config.ingredients.length > 0 && (
          <fieldset className="grid gap-3 border-t border-hairline pt-4">
            <legend className="float-left mb-1 text-base font-semibold">{c.recipe}</legend>
            {item.recipe.map((r, rIdx) => (
              <div key={rIdx} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field
                    as="select"
                    label={c.recipeIngredient}
                    value={r.ingredient}
                    onChange={(e) =>
                      onChange({
                        recipe: item.recipe.map((line, li) => (li === rIdx ? { ...line, ingredient: e.target.value } : line)),
                      })
                    }
                  >
                    {config.ingredients.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name} ({g.buy_unit})
                      </option>
                    ))}
                  </Field>
                </div>
                <div className="w-24 shrink-0">
                  <Field
                    label={c.recipeQty}
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    step="0.05"
                    value={r.qty_per_unit}
                    className="tabular-nums"
                    onChange={(e) =>
                      onChange({
                        recipe: item.recipe.map((line, li) =>
                          li === rIdx ? { ...line, qty_per_unit: Math.max(0.01, Number(e.target.value) || 0.01) } : line,
                        ),
                      })
                    }
                  />
                </div>
                <button
                  type="button"
                  aria-label={`${c.remove} ${r.ingredient}`}
                  onClick={() => onChange({ recipe: item.recipe.filter((_, li) => li !== rIdx) })}
                  className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-control text-bad hover:bg-alert-soft"
                >
                  <Icon name="x" className="size-5" />
                </button>
              </div>
            ))}
            <div>
              <Button
                variant="secondary"
                onClick={() =>
                  onChange({ recipe: [...item.recipe, { ingredient: config.ingredients[0].name, qty_per_unit: 0.25 }] })
                }
              >
                {c.addRecipe}
              </Button>
            </div>
          </fieldset>
        )}
      </div>

      <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-hairline bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button variant="quiet" className="text-bad! hover:bg-alert-soft!" onClick={onRemove}>
          {c.removeItem}
        </Button>
        <Button onClick={() => ref.current?.close()}>{c.done}</Button>
      </div>
    </dialog>
  );
}
