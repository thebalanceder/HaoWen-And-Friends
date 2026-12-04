"use server";
// P13 login: email + password through Supabase Auth. No email is sent ("Confirm email" is off in Supabase).
import { redirect } from "next/navigation";
import { userDb } from "@/lib/db";
import { loginError, toCredentials, type LoginError } from "./session";

export type LoginResult = { ok: false; error: LoginError };

/** Sign in to an existing account. Success → Tonight (currentShopId sends a shopless account on to Setup). */
export async function signIn(email: string, password: string): Promise<LoginResult> {
  const c = toCredentials(email, password);
  if (!c.ok) return c;
  try {
    const db = await userDb();
    const { error } = await db.auth.signInWithPassword({ email: c.email, password: c.password });
    if (error) {
      if (error.code !== "invalid_credentials") console.error("login: sign in failed", error.code, error.message);
      return { ok: false, error: loginError(error.code) };
    }
  } catch (e) {
    console.error("login: sign in failed", e);
    return { ok: false, error: "failed" };
  }
  redirect("/tonight");
}

/** Make a new account. Someone who built a shop in Setup without an account (an anonymous user) gets the email and
 *  password added to that same account, so the shop stays theirs. */
export async function createAccount(email: string, password: string): Promise<LoginResult> {
  const c = toCredentials(email, password);
  if (!c.ok) return c;
  try {
    const db = await userDb();
    const { data: { user } } = await db.auth.getUser();
    if (user?.is_anonymous) {
      const { data, error } = await db.auth.updateUser({ email: c.email, password: c.password });
      if (error) {
        console.error("login: adding an email to the anonymous account failed", error.code, error.message);
        return { ok: false, error: loginError(error.code) };
      }
      // "Confirm email" is off, so the email is set at once; if Supabase wants a confirmation, it shows here
      if (data.user?.email !== c.email) {
        console.error("login: Supabase is waiting for an email confirmation on the anonymous upgrade");
        return { ok: false, error: "failed" };
      }
    } else {
      const { data, error } = await db.auth.signUp({ email: c.email, password: c.password });
      if (error) {
        if (loginError(error.code) === "failed") console.error("login: sign up failed", error.code, error.message);
        return { ok: false, error: loginError(error.code) };
      }
      if (!data.session) {
        // "Confirm email" was turned back on, or the email is taken (Supabase hides which): nothing to sign in with
        console.error("login: sign up returned no session");
        return { ok: false, error: "email_used" };
      }
    }
  } catch (e) {
    console.error("login: sign up failed", e);
    return { ok: false, error: "failed" };
  }
  redirect("/tonight");
}

export async function signOut(): Promise<never> {
  const db = await userDb();
  await db.auth.signOut();
  redirect("/login");
}
