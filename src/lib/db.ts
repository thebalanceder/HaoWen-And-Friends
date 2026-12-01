// Supabase clients. Server-only: never import from a client component.
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set (.env.local)`);
  return v;
};

/** Service role: bypasses RLS. Only for trusted server code (webhooks, demo clone, jobs). */
export function adminDb() {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** The signed-in seller's client (RLS applies). Use in server components, actions and route handlers. */
export async function userDb() {
  const store = await cookies();
  return createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // called from a server component: cookies are read-only there; middleware refreshes the session
        }
      },
    },
  });
}
