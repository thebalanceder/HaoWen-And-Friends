"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { sendLink, type LinkResult } from "./actions";

const field =
  // field edges use muted, not hairline: form controls need 3:1 against the card (WCAG 1.4.11)
  "w-full min-h-11 rounded-control border border-muted bg-canvas px-3 text-text placeholder:text-muted " +
  "transition-[border-color] duration-[120ms] hover:border-text focus-visible:border-focus";

/** Email box → "Check your email". The link opens on the same phone (the sign-in code is kept in this browser). */
export function LoginForm({ lang }: { lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  const ids = { email: useId(), hint: useId() };
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<LinkResult | null>(null);
  const [pending, start] = useTransition();

  if (result?.ok) {
    return (
      <div role="status" className="grid gap-3">
        <p className="font-semibold">{s("login.sent")}</p>
        <p className="text-muted">
          {s("login.sent_to")} <span className="font-semibold break-all text-text">{result.email}</span>.{" "}
          {s("login.same_phone")}
        </p>
        <div>
          <Button variant="secondary" onClick={() => setResult(null)}>{s("login.other_email")}</Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) start(async () => setResult(await sendLink(email)));
      }}
    >
      <div className="grid gap-1">
        <label htmlFor={ids.email} className="font-semibold">{s("login.email")}</label>
        <input
          id={ids.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          placeholder="ani@gmail.com"
          aria-describedby={result && !result.ok ? ids.hint : undefined}
          aria-invalid={result && !result.ok && result.error === "bad_email" ? true : undefined}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={field}
        />
      </div>
      <Button type="submit" block loading={pending} loadingText={s("login.sending")} disabled={!email.trim()}>
        {s("login.send")}
      </Button>
      {result && !result.ok ? (
        <p id={ids.hint} role="alert" className="text-sm text-bad">
          {s(result.error === "bad_email" ? "login.bad_email" : "login.send_failed")}
        </p>
      ) : null}
    </form>
  );
}
