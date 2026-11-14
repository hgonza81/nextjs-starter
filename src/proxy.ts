import { type NextRequest, NextResponse } from "next/server";
import { buildCsp } from "@/lib/csp";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { createProxySupabaseClient } from "@/lib/supabase/proxy";

/**
 * Per-request nonce CSP (PH-FR-15, ADR 0014) plus Supabase session refresh
 * (AUTH-NFR-02, ADR 0018).
 *
 * The CSP goes on the request headers too: Next reads the nonce from there
 * and stamps it on its own scripts during server rendering. The proxy is UX
 * and hardening, not an auth boundary: it makes no authorization decision and
 * never redirects for auth (AUTH-FL-03-AC-7); pages and actions authorize
 * with `getUser()`.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp({
    nonce,
    pathname: request.nextUrl.pathname,
    supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    isDevelopment: serverEnv.NODE_ENV === "development",
  });

  // The only place a response is created: `NextResponse.next` returns a fresh
  // response, so a refresh that rebuilds it must re-apply nonce and CSP.
  const buildResponse = (): NextResponse => {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("Content-Security-Policy", csp);
    const next = NextResponse.next({ request: { headers: requestHeaders } });
    next.headers.set("Content-Security-Policy", csp);
    return next;
  };

  let response = buildResponse();

  const supabase = createProxySupabaseClient(request, (cookies, headers) => {
    // Request cookies too: the page rendered in this same request must read
    // the refreshed session.
    cookies.forEach(({ name, value }) => request.cookies.set(name, value));
    response = buildResponse();
    cookies.forEach(({ name, value, options }) =>
      response.cookies.set(name, value, options),
    );
    // Cache headers keep a CDN from caching a response that carries a session.
    Object.entries(headers).forEach(([key, value]) =>
      response.headers.set(key, value),
    );
  });

  // Verifies locally and refreshes an expiring token; the result is unused.
  // An Auth outage must never make the proxy throw: the request continues with
  // the CSP and no cookie change, so `/login` and `/signup` can render their
  // outage state and `/dashboard` shows the error page (AUTH-FL-03-AC-6).
  try {
    await supabase.auth.getClaims();
  } catch {
    // Deliberately ignored: pages and actions verify with `getUser()` and
    // handle the outage themselves.
  }

  return response;
}

export const config = {
  matcher: [
    {
      // Excludes `api`: JSON routes carry no CSP (documented limit, ADR 0014).
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
