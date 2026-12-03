// P13: the magic link lands here. It carries a one-time `code` (PKCE), or a `token_hash` + `type` (e.g. an
// anonymous account confirming its new email). Either way: start the session, then open Tonight.
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { userDb } from "@/lib/db";

const TYPES = new Set<EmailOtpType>(["magiclink", "email", "signup", "email_change", "invite", "recovery"]);

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const code = q.get("code");
  const tokenHash = q.get("token_hash");
  const type = q.get("type") as EmailOtpType | null;
  const to = (path: string) => NextResponse.redirect(new URL(path, req.nextUrl.origin));

  try {
    const db = await userDb();
    const { error } = code
      ? await db.auth.exchangeCodeForSession(code)
      : tokenHash && type && TYPES.has(type)
        ? await db.auth.verifyOtp({ token_hash: tokenHash, type })
        : { error: new Error(q.get("error_description") ?? "no code in the link") };
    if (error) {
      console.error("login: link failed", error.message);
      return to("/login?e=link");
    }
    return to("/tonight");
  } catch (e) {
    console.error("login: link failed", e);
    return to("/login?e=link");
  }
}
