import type { CookieOptions } from "@supabase/ssr";

import { serverEnv } from "@/lib/env.server";

/**
 * Cookie options forced on every session cookie the app writes (ADR 0018,
 * AUTH-NFR-02). `@supabase/ssr` defaults to `httpOnly: false` because its
 * browser client reads the cookie from `document.cookie`; this app has no
 * browser client, so the session must be unreadable by JavaScript.
 *
 * One constant shared by all three factories so actions, pages and the proxy
 * cannot drift. Forcing the same options on sign-out is also what makes the
 * removal cookies (`Max-Age=0`) match the cookies that were set.
 * `secure` is off outside production because Safari rejects `Secure` cookies
 * over plain `http://localhost` (spike outcome, ADR 0018).
 */
export const FORCED_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: serverEnv.NODE_ENV === "production",
  path: "/",
} as const satisfies CookieOptions;

/** Merges the library's options (maxAge, expires, ...) with the forced ones. */
export function withForcedCookieOptions(options: CookieOptions): CookieOptions {
  return { ...options, ...FORCED_COOKIE_OPTIONS };
}
