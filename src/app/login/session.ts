// P13: plain rules behind login. No Supabase here, so they test without a network.
import { z } from "zod";

const Email = z.string().trim().toLowerCase().pipe(z.email());

/** What the seller typed in the login box → one clean email address, or null (nothing is sent). */
export function toEmail(input: unknown): string | null {
  const r = Email.safeParse(input);
  return r.success ? r.data : null;
}

export type LoginError = "bad_email" | "short_password" | "wrong_password" | "email_used" | "too_many" | "failed";

/** Supabase's own minimum (Authentication → Providers → Email). */
export const MIN_PASSWORD = 6;

/** The login form's two boxes → what goes to Supabase. The password is kept exactly as typed (spaces count). */
export function toCredentials(
  email: unknown,
  password: unknown,
): { ok: true; email: string; password: string } | { ok: false; error: LoginError } {
  const clean = toEmail(email);
  if (!clean) return { ok: false, error: "bad_email" };
  if (typeof password !== "string" || password.length < MIN_PASSWORD) return { ok: false, error: "short_password" };
  return { ok: true, email: clean, password };
}

const BY_CODE: Record<string, LoginError> = {
  invalid_credentials: "wrong_password",
  user_already_exists: "email_used",
  email_exists: "email_used",
  weak_password: "short_password",
  email_address_invalid: "bad_email",
  over_request_rate_limit: "too_many",
};

/** A Supabase Auth error code → the message the seller sees. Unknown → a plain try-again. */
export function loginError(code: string | undefined): LoginError {
  return (code && BY_CODE[code]) || "failed";
}

export type OwnShop = { id: string; is_demo: boolean; created_at: string };

/** The shop the seller app opens: a real shop before a demo copy, then the oldest. None → null (go to Setup).
 *  Try demo makes its copies in the same instant, so a tie goes to the lower id: the same shop opens every visit. */
export function pickShop(shops: OwnShop[]): string | null {
  const sorted = [...shops].sort((a, b) =>
    Number(a.is_demo) - Number(b.is_demo) || Date.parse(a.created_at) - Date.parse(b.created_at) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sorted[0]?.id ?? null;
}
