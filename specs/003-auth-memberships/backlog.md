# Backlog — epic 003

- Rate limiting for login and sign-up (known gap, decision D6; see `reviews/architect.md` and the GoTrue IP spike).
  - **Spike 3 outcome (AUTH-T-06, 2026-11-13).** No limiter built, no config changed. Local stack: GoTrue v2.197.0 (image `public.ecr.aws/supabase/gotrue:v2.197.0`), `supabase/config.toml` `[auth.rate_limit]` has `sign_in_sign_ups = 30`, `token_refresh = 150`.
    1. **Locally no per-IP sign-in/sign-up limit is active.** The Supabase CLI passes only some limits to the Auth container (`docker inspect supabase_auth_nextjs-starter --format '{{range .Config.Env}}{{println .}}{{end}}' | grep RATE_LIMIT` lists `VERIFY`, `TOKEN_REFRESH`, `SMS_SENT`, `ANONYMOUS_USERS`, `EMAIL_SENT`, `WEB3`, `OTP`; nothing for sign-in/sign-ups, and `EMAIL_SENT` is 360000, not the configured 2). Evidence with `curl` against `$API_URL/auth/v1`: 300 wrong-password `POST /token?grant_type=password` with no forwarded IP returned 300 x `400 invalid_credentials` (no 429); 60 `POST /signup` with distinct emails and a fixed `X-Forwarded-For: 9.9.9.9` returned 60 x 200; 60 sign-ins with a different `X-Forwarded-For` each returned 60 x 400; 200 refresh-token requests with a bogus token returned 200 x 400. A 429 and its error code (`over_request_rate_limit`) could therefore not be provoked locally, and per-IP versus global behavior is not observable on this stack. Local tests must not depend on rate limits.
    2. **Per-email limits** (documented, not exercised locally): sign-up confirmation, `/otp` and `/recover` allow one request per 60 s per user; they are mail-related and irrelevant to this epic (confirmations are off).
    3. **Which IP hosted GoTrue limits (Supabase docs, https://supabase.com/docs/guides/auth/rate-limits, read 2026-11-13, not verified on a cloud project):** the limits are per IP of the caller. A call made from the Next server shows the server's egress IP, so all visitors can share one bucket (30 sign-ups/sign-ins per 5 min for everyone, a self-inflicted outage under load or a cheap denial of service). The visitor IP is used only if the server sends `Sb-Forwarded-For: <visitor IP>` with a secret API key (legacy anon/service-role keys are documented as unsupported) and the project has "forwarded IP" enabled (dashboard, Authentication, Rate Limits, or Management API `security_sb_forwarded_for_enabled`). This conflicts with the current design (anon key only, service-role key unused), so enabling it needs an architect decision and a new key type.
    4. **Email case:** already covered by Spike 1 (ADR 0017, "Spike outcome", item 4); not repeated.
    - **Consequence for D6:** assumption not disproved: no limiter in this epic. Before production: (a) check the real limit and IP behavior on the cloud project (add to the pre-deploy checklist); (b) decide between `Sb-Forwarded-For` with a secret key or an app-side limiter at the seam `src/proxy.ts` (visitor IP from the platform's forwarded header), in a later epic with its own ADR.
- Known gap (AUTH-FR-09): GoTrue's own user-update endpoint is reachable with the public anon key plus a user token, so an email change could bypass the app (with `enable_confirmations = false` it may apply without confirmation). The app offers no way to change the email; the architect may close the gap later by Auth config or a proxy.

## Flaky test found during AUTH-T-11 (fixed in AUTH-T-48)

- **Fixed (AUTH-T-48):** root cause confirmed as the millisecond resolution of `Date.getTime()`: Postgres stores microseconds, the insert and the later update (separate transactions) can share a millisecond, so `toBeGreaterThan` tied. The trigger is correct. The test now compares `updated_at` in epoch microseconds (exact bigint) for the three "advances updated_at" assertions.

- `tests/db/set-updated-at.test.ts` (PH-AC-69, "a client-supplied updated_at is overwritten") failed once in a full `pnpm test:db` run and passed on every re-run. Likely cause: it compares `updated_at` with `getTime()` (millisecond resolution), so two writes in the same millisecond tie. Fix: wait for a clock tick or compare at microsecond precision. Not caused by epic 003.

## E2E specs import the copy constants with an eslint-disable (found in AUTH-T-27)

- `tests/e2e/auth-signup.spec.ts` imports `../../src/modules/auth/copy` with one `eslint-disable-next-line no-restricted-imports`, because `@/modules/auth` pulls in server-only code that Playwright cannot load. Later E2E tasks (T-30, T-35, T-37 to T-39) should reuse the same pattern. Cleaner fix for a later epic: a lint allowance for `copy.ts` in tests, or a client-safe entry point that re-exports the copy.
- The sign-up happy path only asserts the `/dashboard` URL and the httpOnly session cookies; tighten it with the company-name assertion in T-35 (marked `TODO(AUTH-T-32/T-35)` in the spec).

## Architect final check (AUTH-T-42)

- `connect-src` still includes the Supabase origin (`src/lib/csp.ts`, ADR 0014) although ADR 0018 has no browser client; remove it (and update ADR 0014 and `csp.test.ts`) or record it as a deliberate choice.
- The "earliest membership" rule is protected by convention only; a lint selector limiting `memberships` imports to `src/modules/tenants` would enforce it (optional).
- When `role` or invitations arrive: `handle_new_user` must insert the role explicitly and branch on invitation metadata in the same migration (see `docs/architecture.md`, last section).

## Mislabelled AC numbers in E2E titles (found in AUTH-T-43, G4; low priority)

- Several E2E test titles carry AC numbers that do not match `spec.md` section 6, so a grep by ID is misleading. The coverage table in `ac-coverage.md` maps by what each test does. Relabel when the files are next touched:
  - `tests/e2e/auth-signup.spec.ts`: the empty-submit test is titled AC-3/AC-4 (spec: AC-2); the whitespace-only test AC-5 (spec: AC-15); the passwords-cleared test AC-9; the happy path "AC-1, AC-2".
  - `tests/e2e/auth-login.spec.ts`: the empty and malformed tests are titled AC-3 (spec: AC-4).
  - `tests/e2e/auth-dashboard.spec.ts`: the signed-in redirect tests are titled AUTH-FL-05-AC-3 (spec: AC-4; AC-3 is the signed-out visitor).
