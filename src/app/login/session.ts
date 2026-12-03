// P13: plain rules behind login. No Supabase here, so they test without a network.
import { z } from "zod";

const Email = z.string().trim().toLowerCase().pipe(z.email());

/** What the seller typed in the login box → one clean email address, or null (nothing is sent). */
export function toEmail(input: unknown): string | null {
  const r = Email.safeParse(input);
  return r.success ? r.data : null;
}

export type OwnShop = { id: string; is_demo: boolean; created_at: string };

/** The shop the seller app opens: a real shop before a demo copy, then the oldest. None → null (go to Setup). */
export function pickShop(shops: OwnShop[]): string | null {
  const sorted = [...shops].sort((a, b) =>
    Number(a.is_demo) - Number(b.is_demo) || Date.parse(a.created_at) - Date.parse(b.created_at));
  return sorted[0]?.id ?? null;
}
