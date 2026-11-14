import "server-only";

import {
  isAuthApiError,
  isAuthRetryableFetchError,
} from "@supabase/supabase-js";

import { createReadSupabaseClient } from "@/lib/supabase/server";

import type { VerifiedContext } from "./verified-context";

/**
 * Outcome of asking Supabase Auth who the caller is. Three distinct cases
 * because an Auth outage must never look like "signed out" (AUTH-FL-03-AC-6):
 * a signed-in user would be sent to `/login` for no reason.
 */
export type GetUserOutcome =
  | { readonly status: "authenticated"; readonly context: VerifiedContext }
  | { readonly status: "no_session" }
  | { readonly status: "auth_unreachable" };

const SERVER_ERROR_STATUS = 500;

/**
 * Validates the session cookie against Supabase Auth (`getUser()`, a server
 * round trip) and returns a `VerifiedContext`. `getClaims()` is deliberately
 * not used: it keeps a revoked session valid until the token expires
 * (ADR 0018, AUTH-FL-03-AC-7).
 *
 * Uses the read-only client, so it is safe in Server Components, layouts and
 * Server Actions alike; the proxy has already refreshed the cookies.
 *
 * Never throws: a missing, tampered, expired or revoked session is
 * `no_session`; a network failure or a 5xx from Auth is `auth_unreachable`.
 */
export async function getUser(): Promise<GetUserOutcome> {
  try {
    const supabase = await createReadSupabaseClient();
    const { data, error } = await supabase.auth.getUser();

    if (error !== null) {
      const isOutage =
        isAuthRetryableFetchError(error) ||
        (isAuthApiError(error) && error.status >= SERVER_ERROR_STATUS);
      return isOutage
        ? { status: "auth_unreachable" }
        : { status: "no_session" };
    }
    if (data.user === null) {
      return { status: "no_session" };
    }
    // Claims stay empty: `withRls` sets `sub` and `role` itself, and nothing
    // else from the user record is needed to authorize.
    return {
      status: "authenticated",
      context: { userId: data.user.id, claims: {} },
    };
  } catch {
    // supabase-js can throw (not return) on a failed fetch in some paths; that
    // is an outage, never a sign-out. No details are logged: they could
    // include request data.
    return { status: "auth_unreachable" };
  }
}
