import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { publicEnv } from "@/lib/env";

import { withForcedCookieOptions } from "./cookie-options";

/**
 * Supabase Auth client for Server Actions and Route Handlers: the only place
 * that may write the session cookies (sign-up, login, sign-out, ADR 0018).
 * Auth only; data goes through Drizzle (C10).
 *
 * Do not use it in Server Components or layouts: `cookies().set` throws there
 * (use `createReadSupabaseClient`).
 */
export async function createActionSupabaseClient() {
  const cookieStore = await cookies();
  return createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet) => {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, withForcedCookieOptions(options));
          }
        },
      },
    },
  );
}

/**
 * Supabase Auth client for Server Components and layouts: reads the session
 * and never writes cookies. `setAll` is a deliberate no-op because
 * `cookies().set` throws during rendering and the proxy has already refreshed
 * the session for this request (ADR 0018 spike, item 2).
 */
export async function createReadSupabaseClient() {
  const cookieStore = await cookies();
  return createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: () => {},
      },
    },
  );
}
