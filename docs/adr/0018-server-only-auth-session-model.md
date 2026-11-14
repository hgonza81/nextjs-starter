# 0018. Server-only Auth session model with httpOnly cookies

Status: Accepted
Date: 2026-11-13
Epic: 003-auth-memberships

## Context
AUTH-NFR-02 requires the session in httpOnly cookies. In the installed `@supabase/ssr` 0.12.7, `DEFAULT_COOKIE_OPTIONS` is `{ path: "/", sameSite: "lax", httpOnly: false, maxAge: 400 days }` because the browser client reads the cookie from `document.cookie`. With the default two-client setup the requirement is not met and an XSS could read the refresh token. The choice also decides whether a browser Supabase client exists at all, what `connect-src` needs (ADR 0014), and how forms and sign-out are written.

## Options considered
1. **Server-only Auth.** No browser Supabase client; sign-up, login and sign-out are Server Actions; the proxy and Server Components use the SSR server client; `setAll` forces `httpOnly: true`, `sameSite: "lax"`, `secure` in production. Pros: meets AUTH-NFR-02, tokens out of reach of XSS, no Supabase origin in `connect-src`. Cons: passwords transit our server in action bodies; realtime or client-side auth listeners are not available.
2. **Standard setup with a browser client.** Pros: easy to extend to realtime and client listeners. Cons: session cookie readable by JavaScript; does not meet AUTH-NFR-02.
3. **Browser client with a custom cookie bridge.** Rejected: complexity with no feature that needs it.

## Decision
Option 1.
- Client factories (`@supabase/ssr`, Auth only) live in `src/lib/supabase/` (domain-free; `lib` may not import `db` or `modules`). Server and proxy variants only; no browser factory.
- `setAll` overrides cookie options with `httpOnly: true`, `sameSite: "lax"` (or stricter), `secure` in production.
- Authorization in pages and Server Actions uses `supabase.auth.getUser()` (server-validated), not `getClaims()`: a session revoked in another tab (AUTH-FL-03 B) must be rejected, whereas `getClaims()` verifies the JWT locally and keeps a revoked session valid until the access token expires (`jwt_expiry` 3600 s).
- The proxy may use `getClaims()` for refresh and the UX redirect only; it is not a boundary. The dashboard layout and page call `getUser()` themselves and render nothing without a session.
- Session refresh is one function in `src/proxy.ts` composed with the CSP of ADR 0014: every response recreated in `setAll` carries the nonce request header and the CSP response header again; the matcher keeps excluding `/api`.
- `auth` owns the factories' use, `getUser()`, `VerifiedContext` and `defineAuthedAction` (which needs the membership check through `@/db`, so it cannot live in `lib`). Modules do not import each other; pages compose.
- Messages from Auth or the database are never forwarded to the client; login maps `invalid_credentials` to one fixed message. Passwords are never logged or echoed in a `Result` (C8).
- Spike: confirm `httpOnly` cookies via `setAll` through sign-up, login, refresh and sign-out. "Back after sign-out" (AUTH-FL-04-AC-2) is proven by an E2E test on a production build.

## Consequences
- Positive: requirement met without a custom mechanism; smaller client bundle; stricter CSP.
- Negative: no realtime or client-side `onAuthStateChange`; every auth interaction is a server round trip. GoTrue may see the server IP instead of the user's, so its per-IP rate limits may never trigger per user or may lock everyone out together (spike; rate limiting is not in this epic, recorded in the backlog; the seam is `src/proxy.ts`).
- Revisit when realtime or client-side auth listeners are wanted; that needs a new ADR (browser client, non-httpOnly cookie or a token handoff, `connect-src`).

## References
- specs/003-auth-memberships/reviews/architect.md (Question 2) and questions.md (D2)
- `@supabase/ssr` 0.12.7 source (`DEFAULT_COOKIE_OPTIONS`); ADR 0001, 0004, 0014, 0015
