import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import type { NextRequest } from "next/server";

import { publicEnv } from "@/lib/env";

import { withForcedCookieOptions } from "./cookie-options";

/**
 * Supabase Auth client for the proxy (ADR 0018). Reads the request cookies and
 * hands every cookie write to `onSetCookies`, already carrying the forced
 * options and together with the cache headers the library asks for.
 *
 * The caller owns the response: in `onSetCookies` it must write the cookies to
 * `request.cookies` as well as to the response it rebuilds (so the page
 * rendered in the same request sees the refreshed session), rebuild the
 * response through its single builder (nonce and CSP), and copy the headers.
 */
export function createProxySupabaseClient(
  request: NextRequest,
  onSetCookies: SetAllCookies,
) {
  return createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet, headers) => {
          onSetCookies(
            cookiesToSet.map(({ name, value, options }) => ({
              name,
              value,
              options: withForcedCookieOptions(options),
            })),
            headers,
          );
        },
      },
    },
  );
}
