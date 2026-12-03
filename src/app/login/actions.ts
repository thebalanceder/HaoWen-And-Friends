"use server";
// P13 login: email magic link through Supabase Auth. The link comes back to /login/callback.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { userDb } from "@/lib/db";
import { toEmail } from "./session";

export type LinkResult = { ok: true; email: string } | { ok: false; error: "bad_email" | "send_failed" };

/** This site's address as the browser sees it (localhost, a Vercel preview or the live URL). */
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Email the seller a sign-in link. Someone who built a shop in Setup without an email (an anonymous account)
 *  gets the email added to that same account, so the shop stays theirs. */
export async function sendLink(input: string): Promise<LinkResult> {
  const email = toEmail(input);
  if (!email) return { ok: false, error: "bad_email" };
  try {
    const db = await userDb();
    const emailRedirectTo = `${await origin()}/login/callback`;
    const { data: { user } } = await db.auth.getUser();
    if (user?.is_anonymous) {
      const { error } = await db.auth.updateUser({ email }, { emailRedirectTo });
      if (!error) return { ok: true, email };
      // the email already has an account: sign in to that one instead
      console.warn("login: could not add email to the anonymous account", error.message);
    }
    const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo, shouldCreateUser: true } });
    if (error) {
      console.error("login: sending the link failed", error.message);
      return { ok: false, error: "send_failed" };
    }
    return { ok: true, email };
  } catch (e) {
    console.error("login: sending the link failed", e);
    return { ok: false, error: "send_failed" };
  }
}

export async function signOut(): Promise<never> {
  const db = await userDb();
  await db.auth.signOut();
  redirect("/login");
}
