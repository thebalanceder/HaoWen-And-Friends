"use client";
// Telegram in Shop settings: connect the shop's own bot (token stays on the server), the shared-bot link as a
// fallback, and the seller's bot texts.
import { useEffect, useState } from "react";
import { Button, buttonClass } from "@/components/Button";
import { findBotToken } from "@/lib/channels/botToken";
import { Card } from "@/components/Card";
import { Field } from "@/components/Field";
import type { Copy } from "./copy";

const KEYS = ["ask_name", "welcome", "menu_header", "order_received"] as const;
type Key = (typeof KEYS)[number];
type Texts = Partial<Record<Key, string>>;
type State = { bot: { username: string; name: string } | null; texts: Texts; defaults: Record<Key, string> };

export function TelegramCard({ shopId, sharedBot, c }: { shopId: string; sharedBot: string | null; c: Copy }) {
  const [state, setState] = useState<State | null>(null);
  const [token, setToken] = useState("");
  const [texts, setTexts] = useState<Texts>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [cmdCopied, setCmdCopied] = useState(false);

  useEffect(() => {
    setState(null);
    setCopied(false);
    fetch(`/api/telegram/shop-bot?shop=${encodeURIComponent(shopId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<State>) : null))
      .then((s) => {
        setState(s);
        setTexts(s?.texts ?? {});
      })
      .catch(() => setState(null));
  }, [shopId]);

  const call = async (method: string, body?: object, done?: string) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const url = method === "DELETE" ? `/api/telegram/shop-bot?shop=${encodeURIComponent(shopId)}` : "/api/telegram/shop-bot";
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: body ? JSON.stringify({ shopId, ...body }) : undefined,
      });
      const json = (await res.json().catch(() => null)) as (State & { error?: string }) | null;
      if (!res.ok || !json) return setError(json?.error ?? `Error ${res.status}`);
      setState(json);
      setTexts(json.texts);
      setToken("");
      if (done) setNote(done);
    } catch {
      setError(`Network error`);
    } finally {
      setBusy(false);
    }
  };

  const found = findBotToken(token);
  const own = state?.bot;
  const ownLink = own ? `https://t.me/${own.username}` : null;
  // Opening this link sends `/start <shop id>` to the shared bot, which ties the chat to this shop.
  const sharedLink = sharedBot ? `https://t.me/${sharedBot}?start=${shopId}` : null;

  return (
    <Card>
      <h2 className="text-xl font-semibold">{c.telegram}</h2>

      <div className="grid gap-2">
        <h3 className="font-semibold">{c.ownBot}</h3>
        {own && ownLink ? (
          <>
            <p className="text-sm">{c.ownBotConnected(own.name)}</p>
            <a href={ownLink} target="_blank" rel="noreferrer" className="break-all text-sm font-medium underline">
              {ownLink}
            </a>
            <div>
              <Button variant="secondary" loading={busy} onClick={() => call("DELETE")}>
                {c.ownBotDisconnect}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">{c.ownBotHint}</p>
            <ol className="grid list-decimal gap-1 pl-5 text-sm">
              {c.ownBotSteps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
                {c.ownBotOpen}
              </a>
              <Button
                variant="secondary"
                onClick={() => navigator.clipboard?.writeText("/newbot").then(() => setCmdCopied(true), () => {})}
              >
                {cmdCopied ? c.telegramCopied : c.ownBotCopyCmd}
              </Button>
            </div>
            <Field
              as="textarea"
              label={c.ownBotToken}
              value={token}
              autoComplete="off"
              spellCheck={false}
              placeholder="123456789:AAH…"
              hint={found ? c.ownBotFound : c.ownBotLost}
              error={token.trim() && !found ? c.ownBotNotFound : undefined}
              onChange={(e) => setToken(e.target.value)}
            />
            <div>
              <Button
                loading={busy}
                loadingText={c.ownBotConnecting}
                disabled={!found || !state}
                onClick={() => call("POST", { token: found })}
              >
                {c.ownBotConnect}
              </Button>
            </div>
          </>
        )}
      </div>

      {!own && (
        <div className="grid gap-2">
          {sharedLink ? (
            <>
              <p className="text-sm text-muted">
                {c.sharedBot} {c.telegramHint}
              </p>
              <a href={sharedLink} target="_blank" rel="noreferrer" className="break-all text-sm font-medium underline">
                {sharedLink}
              </a>
              <div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(sharedLink).then(() => setCopied(true), () => {});
                  }}
                >
                  {copied ? c.telegramCopied : c.telegramCopy}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">{c.telegramOff}</p>
          )}
        </div>
      )}

      {state && (
        <div className="grid gap-3">
          <div>
            <h3 className="font-semibold">{c.botTexts}</h3>
            <p className="text-sm text-muted">{c.botTextsHint}</p>
          </div>
          {KEYS.map((k) => (
            <Field
              key={k}
              as="textarea"
              label={c.botTextLabels[k]}
              value={texts[k] ?? ""}
              placeholder={state.defaults[k]}
              rows={k === "order_received" ? 5 : 2}
              onChange={(e) => setTexts((t) => ({ ...t, [k]: e.target.value }))}
            />
          ))}
          <div>
            <Button variant="secondary" loading={busy} onClick={() => call("PUT", { texts }, c.botTextsSaved)}>
              {c.botTextsSave}
            </Button>
          </div>
        </div>
      )}

      {(error || note) && (
        <p role={error ? "alert" : "status"} className={`text-sm ${error ? "text-bad" : "text-ok"}`}>
          {error ?? note}
        </p>
      )}
    </Card>
  );
}
