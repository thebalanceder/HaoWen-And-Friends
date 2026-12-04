"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { t, type Lang, type StringKey } from "@/lib/strings";
import { createAccount, signIn, type LoginResult } from "./actions";
import { MIN_PASSWORD } from "./session";

type Mode = "sign_in" | "create";

/** Email + password. Sign in, or create an account. Success redirects on the server (Tonight, or Setup with no shop). */
export function LoginForm({ lang }: { lang: Lang }) {
  const s = (k: StringKey) => t(lang, k);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [mode, setMode] = useState<Mode>("sign_in");
  const [result, setResult] = useState<LoginResult | null>(null);
  const [pending, start] = useTransition();

  const error = result?.error;
  const submit = (m: Mode) => {
    if (pending) return;
    setMode(m);
    start(async () => setResult(await (m === "create" ? createAccount : signIn)(email, password)));
  };
  const ready = email.trim() !== "" && password !== "";

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit("sign_in");
      }}
    >
      <Field
        label={s("login.email")}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        placeholder="ani@gmail.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={error === "bad_email" ? s("login.bad_email") : undefined}
      />
      <div className="grid gap-1.5">
        <Field
          label={s("login.password")}
          type={show ? "text" : "password"}
          autoComplete={mode === "create" ? "new-password" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={MIN_PASSWORD}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={s("login.password_hint")}
          error={error === "short_password" ? s("login.short_password") : undefined}
        />
        <div>
          <Button variant="quiet" type="button" aria-pressed={show} onClick={() => setShow(!show)} className="px-2 text-sm">
            {s(show ? "login.hide" : "login.show")}
          </Button>
        </div>
      </div>
      {error && error !== "bad_email" && error !== "short_password" ? (
        <p role="alert" className="rounded-control border border-alert bg-alert-soft px-3.5 py-2.5 text-sm text-bad">
          {s(`login.${error}`)}
        </p>
      ) : null}
      <div className="grid gap-2">
        <Button type="submit" block disabled={!ready || pending} loading={pending && mode === "sign_in"} loadingText={s("login.signing_in")}>
          {s("login.sign_in")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          block
          disabled={!ready || pending}
          loading={pending && mode === "create"}
          loadingText={s("login.creating")}
          onClick={() => submit("create")}
        >
          {s("login.create")}
        </Button>
      </div>
      <p className="text-sm text-muted">{s("login.forgot")}</p>
    </form>
  );
}
