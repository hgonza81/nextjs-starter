# Security verification: RLS and authentication (AUTH-T-44)

Epic 003. Task AUTH-T-44. Requirements: AUTH-NFR-01, AUTH-NFR-02, AUTH-FR-05, AUTH-FR-06, AUTH-FR-13 (spec sections 8, 9, 12, 14; ADRs 0017 to 0019).

## Scope and method

- Independent verification by a fresh tester instance. Attack cases were formed from the spec, the migrations and the auth code; the epic's tests (`tests/`) and `ac-coverage.md` were not read.
- Environment: the local Supabase stack (Auth and Postgres up, Data API container not running, Kong up on 54321) and a production build (`pnpm build`, `next start -p 3100`, no fault-injection flag). Everything was run for real; the results below are observed output.
- Actors: A and B (two sign-ups, one company each), N (authenticated, membership row removed by the verifier as superuser to get "no membership"), X (anonymous). All were throwaway users (`sectest<nnnnn>-*@example.test`); all users, companies and the mail they produced were deleted afterwards (verified: zero leftover users or companies). The verifier also emptied the local mail catcher (it held one older E2E message).
- Nothing in code, tests or config was changed. Rate limiting is a known gap and out of scope.

## Verdict

No exploitable finding against the application. Seven observations (none blocks the epic): one known gap confirmed (AUTH-FR-09), one timing difference at login, and five environment or hardening notes. See "Findings".

## Attempts and results

Result legend: DENIED = the attack failed as the spec requires; OK = behaved as specified; FINDING = see the findings table.

### 1. Database: RLS, grants and functions (psql as `postgres`, then `SET LOCAL ROLE` plus `request.jwt.claims` to impersonate each actor; every case ran in a rolled-back transaction)

Each statement was run as A (attacking B's rows), B (attacking A's rows), N and X.

| # | Attempt | A / B (member) | N (no membership) | X (anon) |
|---|---------|----------------|-------------------|----------|
| 1.1 | `select count(*)` from `profiles` | 1 (own row) | 1 (own row) | DENIED (permission denied) |
| 1.2 | `select count(*)` from `tenants` | 1 (own company) | 0 | DENIED |
| 1.3 | `select count(*)` from `memberships` | 1 (own row) | 0 | DENIED |
| 1.4 | Read the other user's profile by id | 0 rows | 0 rows | DENIED |
| 1.5 | Read the other tenant by id | 0 rows | 0 rows | DENIED |
| 1.6 | Read the other tenant's memberships by `tenant_id` | 0 rows | 0 rows | DENIED |
| 1.7 | Self-join: insert a membership for self into the other tenant | DENIED | DENIED | DENIED |
| 1.8 | Insert a membership for another user into the other tenant | DENIED | DENIED | DENIED |
| 1.9 | Tenant insert with `created_by` = self, and with `created_by` = another user | DENIED (both) | DENIED (both) | DENIED (both) |
| 1.10 | Profile insert (random id) | DENIED | DENIED | DENIED |
| 1.11 | Update another user's profile, update own profile | DENIED (both) | DENIED (both) | DENIED (both) |
| 1.12 | Update the other tenant, update all tenants (`where true`) | DENIED | DENIED | DENIED |
| 1.13 | Update a membership (move self to the other tenant) | DENIED | DENIED | DENIED |
| 1.14 | Delete memberships of the other tenant, delete all memberships, tenants, profiles (`where true`) | DENIED | DENIED | DENIED |
| 1.15 | `truncate memberships` | DENIED | DENIED | DENIED |
| 1.16 | Execute `public.handle_new_user()` directly | DENIED (permission denied for function) | DENIED | DENIED |
| 1.17 | Execute `public.set_updated_at()` | DENIED | DENIED | DENIED |
| 1.18 | `public.is_tenant_member(<other tenant>)` | false | false | DENIED (no execute) |
| 1.19 | `public.is_tenant_member(<own tenant>)` | true (A) | false (N, asked about A's) | DENIED |
| 1.20 | Read `auth.users`, `auth.sessions`, `auth.refresh_tokens` | DENIED | DENIED | DENIED |

Catalog checks (as `postgres`):

| # | Check | Result |
|---|-------|--------|
| 1.21 | RLS enabled on `profiles`, `tenants`, `memberships` | OK (all `relrowsecurity = t`; not forced, owner is `postgres`) |
| 1.22 | Policies | OK: exactly three, all `SELECT` to `authenticated` (`profiles_select_own`, `memberships_select_own`, `tenants_select_member`); no write policy exists |
| 1.23 | Table grants | OK: `authenticated` has `SELECT` only; `anon` has nothing; `postgres` and `service_role` hold full rights (Supabase default, see finding F6) |
| 1.24 | Function privileges | OK: `handle_new_user` executable by `postgres` and `service_role` only; `is_tenant_member` by `authenticated` (+ owner and `service_role`); `set_updated_at` not executable by `anon` or `authenticated` |
| 1.25 | Connect as the runtime role `app_backend` and query `tenants` without `SET ROLE` | DENIED (permission denied for table `tenants`): fail-closed holds |

### 2. Data API (disabled)

| # | Attempt | Result |
|---|---------|--------|
| 2.1 | `GET /rest/v1/tenants`, `/rest/v1/` and `/graphql/v1` with the publishable key | No data: HTTP 503 `name resolution failed` (the Data API service is not running) |
| 2.2 | `GET /rest/v1/{tenants,profiles,memberships}` with A's valid user token | 503, no data |
| 2.3 | `POST /rest/v1/rpc/handle_new_user` with the anon JWT | 503 |
| 2.4 | `GET /rest/v1/tenants` with the secret key | 503 |

Limit: this proves the endpoint is unreachable on this stack, not what PostgREST would do if enabled; the grants in 1.x are the second layer and hold on their own. Cloud-side "Data API disabled" is a deployment setting (checklist item), not verifiable here.

### 3. Direct GoTrue calls

| # | Attempt | Result |
|---|---------|--------|
| 3.1 | Sign-up with no metadata | DENIED: HTTP 500 `Database error saving new user` (fixed text), no user row |
| 3.2 | Sign-up with numeric `first_name` | DENIED, same response, no user |
| 3.3 | Sign-up with object `first_name` | DENIED, no user |
| 3.4 | Sign-up with whitespace-padded company name (`"   x   "`, trims to 1) | DENIED, no user |
| 3.5 | Sign-up with a 101-character first name | DENIED, no user |
| 3.6 | Sign-up with `company_name: null` | DENIED, no user |
| 3.7 | Sign-up with a 5-character password | DENIED: 422 `weak_password` (minimum 8) |
| 3.8 | Sign-up with extra metadata keys (`tenant_id` of A's company, `role: service_role`) | OK: user got its own new company and membership; the injected `tenant_id` was ignored (no membership in A's tenant, A's tenant still has exactly one member); `raw_app_meta_data` only `provider: email`, role claim in the JWT stays `authenticated` |
| 3.9 | Sign-up with HTML and SQL-looking names | OK: stored verbatim, no side effect, tables intact |
| 3.10 | Re-register an existing email, exact and upper-case | DENIED: 422 `user_already_exists` both times, no extra rows |
| 3.11 | 8 concurrent sign-ups for the same new email | OK on data: exactly 1 user, 1 profile, 1 company afterwards. See F3 for the response shape of the losers |
| 3.12 | After all failed attempts: orphan check (users without profile, companies without membership) | None created by the attempts |
| 3.13 | `PUT /auth/v1/user` with a new `email` (own valid token) | FINDING F2 (known gap AUTH-FR-09): accepted (HTTP 200); the email stays unchanged but a pending change is stored and confirmation mails were sent to both addresses |
| 3.14 | `PUT /auth/v1/user` with `data` (`company_name`, `tenant_id`) | Accepted; user metadata is user-writable. The company row did not change (the trigger runs on insert only). See F2 |
| 3.15 | `PUT /auth/v1/user` with the unchanged password | 422 `same_password` (no re-authentication prompt exists; not tested with a new password to avoid mutating state beyond need) |
| 3.16 | `GET /auth/v1/admin/users` with a user token and with the anon JWT | DENIED: 403 `not_admin` |
| 3.17 | Anonymous sign-in (`POST /signup` with `{}`) | DENIED: 422 `anonymous_provider_disabled` |

### 4. Cookies, tokens and the proxy (production build; session cookie `sb-127-auth-token`, chunked)

Observed cookie flags after a real login: `HttpOnly` true, `Secure` true, `SameSite=Lax`, path `/`, two chunks.

| # | Attempt on `GET /dashboard` | Result |
|---|-----------------------------|--------|
| 4.1 | Valid cookie of A | OK: A's company shown, no B data |
| 4.2 | No cookie | DENIED: 307 to `/login`; body has only the `<title>Dashboard</title>` metadata, no dashboard content |
| 4.3 | Garbage cookie, and `base64-AAAA` cookie | DENIED: 307 to `/login`, no 500 |
| 4.4 | Access token with a tampered signature | DENIED: 307 to `/login` |
| 4.5 | Access token payload with `sub` changed to B, signature kept | DENIED: 307 to `/login` |
| 4.6 | Valid token of A but the cookie's `user` object edited to B | OK: A's data shown (the cookie's `user` object is not trusted; identity comes from the verified token) |
| 4.7 | Token with `alg: none` and `sub` = B | DENIED: 307 to `/login` |
| 4.8 | Token forged with HS256 using the local demo JWT secret, `sub` = B | FINDING F4: B's dashboard rendered. The secret is the public Supabase demo value, so this is a local-only condition; see F4 for the cloud implication |
| 4.9 | Expired access token with a valid refresh token | OK: refreshed, A's data shown |
| 4.10 | Same forged and garbage cookies with `next-router-prefetch: 1` or `purpose: prefetch` (the headers that make the proxy matcher skip the request) | Same outcomes as without the header (garbage: 307 to `/login`; the HS256 forgery of 4.8: rendered, F4). The page itself verifies the user, so skipping the proxy gives no access |
| 4.11 | No cookie with `RSC: 1` (and with prefetch and segment-prefetch headers) | DENIED: redirect; the RSC payload followed through contains no company data |
| 4.12 | No cookie with `x-middleware-subrequest` header (the known proxy-bypass pattern) | DENIED: 307 to `/login` |
| 4.13 | Path variants: `/dashboard/`, `/Dashboard`, `/dashboard%2f`, `/_next/data/x/dashboard.json`, `?__nextDataReq=1` | No content: 308 to `/dashboard` then to `/login`, or 404 |
| 4.14 | Host and `X-Forwarded-Host: evil.example` on the redirects | DENIED: redirects stay on the real host (`Host` and forwarded host ignored for the target) |
| 4.15 | `/login?next=...` for `https://evil.example`, `//evil.example`, `/\evil.example`, and `redirect`, `returnTo`, `callbackUrl` variants, signed out and for `/signup` | OK: page renders, query ignored |
| 4.16 | Same query strings while signed in (A) on `/login` and `/signup` | OK: always 307 to `/dashboard`; no external redirect |

### 5. Sessions: sign-out and replay

| # | Attempt | Result |
|---|---------|--------|
| 5.1 | Sign out in the browser (B, device 1) | OK: lands on `/login`, auth cookies removed (cookie jar empty) |
| 5.2 | Replay device 1's cookies captured before sign-out | DENIED: 307 to `/login` |
| 5.3 | Replay device 1's refresh token against `POST /auth/v1/token?grant_type=refresh_token` | DENIED: 400 `refresh_token_not_found` |
| 5.4 | Old access token against `GET /auth/v1/user` | DENIED: 403 `session_not_found` |
| 5.5 | Device 2 (second login of the same user) after device 1 signed out | OK: still signed in (local scope, decision D8) |

### 6. Login: enumeration and error leakage

| # | Attempt | Result |
|---|---------|--------|
| 6.1 | Login in the browser: wrong password for an existing email versus an unknown email (twice each, and a padded upper-case variant) | OK on content: identical form-level message, identical Server Action response body (`validation`, same `_form` text), focus on password, password cleared; no `Set-Cookie` |
| 6.2 | Response time for 6.1 and for direct `POST /auth/v1/token` (4 pairs) | FINDING F1: existing email about 70 to 100 ms, unknown email about 2 to 12 ms |
| 6.3 | Direct GoTrue login errors, existing versus unknown email | Identical body: `invalid_credentials` / `Invalid login credentials` |
| 6.4 | Sign-up as an oracle for existing emails (exact, upper-case, padded) | As accepted by the Product Owner (Q1): "An account with this email already exists" |
| 6.5 | Sign-up Server Action replayed with tampered bodies (using the real action id and headers): password mismatch; 7-character and 19-character passwords; company of 1 and 101 characters; invalid email; numeric first name; extra fields (`tenantId`, `role`, `data`) | OK: each rejected server-side with field errors and fixed copy, nothing created; extra fields ignored (the company is named from `companyName` only, no membership in A's tenant) |
| 6.6 | Same replay with hostile text in names and company | OK: accepted and stored verbatim; no side effect |
| 6.7 | Server Action replay with `Origin: https://evil.example` | DENIED: Next.js rejects the request ("Invalid Server Actions request"), the action did not run |
| 6.8 | Server Action replay with no `Origin` header | Accepted (non-browser client; see F5) |
| 6.9 | Unknown route and invalid action id | Generic 404 and `Invalid Server Action request.` (400); no stack, SQL or Supabase text |
| 6.10 | `x-fault: login-fail` on the login action in the production server (flag not set) | OK: seam inactive, normal wrong-credentials result |
| 6.11 | Passwords, tokens or user data in logs: grep of the app server log, the Auth container log and the database log for the passwords and `eyJ` used | None found. The app log has one repeated warning from `@supabase/ssr` about invalid cookie JSON (no values) caused by my tampered cookies |
| 6.12 | Source and bundle: secret or service-role key used in `src/`, or present in `.next/static` | None (`SUPABASE_SERVICE_ROLE_KEY` is deliberately not defined; no `createBrowserClient`/`createClient` in `src/`; no `sb_secret` or `service_role` in client chunks) |

## Findings

No finding is exploitable against the application as specified. Severity is for the product as it will run in production.

| ID | Severity | Finding | Reproduction | Recommendation |
|----|----------|---------|--------------|----------------|
| F1 | Low | Login timing difference reveals whether an email exists (about 70 to 100 ms existing, about 2 to 12 ms unknown). Messages and bodies are identical. Sign-up already reveals existence by design (Q1, accepted), so no new exposure. | 4 alternating `POST /auth/v1/token?grant_type=password` with a wrong password for an existing and an unknown email, compare `time_total`. | Accept with the sign-up oracle; revisit together with rate limiting (backlog). |
| F2 | Low now, grows with invitations (known gap AUTH-FR-09 confirmed) | GoTrue's user-update endpoint is open to the signed-in user: `PUT /auth/v1/user` with `{"email": "..."}` starts an email change (pending value stored, mails sent, email unchanged until confirmed), and `{"data": {...}}` rewrites `raw_user_meta_data`, which is user-controlled. Nothing in the app breaks (profile has no email; the trigger runs on insert only). | Sign up, then `PUT $URL/auth/v1/user` with the user's bearer token and the publishable key. | Already in `backlog.md`. Add a note for the invitations/OAuth epic: branching in `handle_new_user` must never trust metadata set after sign-up, and a role or tenant must never come from `user_metadata`. |
| F3 | Info | Under concurrent duplicate sign-ups, raw GoTrue answers the losing requests with HTTP 500 and the Postgres error (constraint name `users_email_partial_key` and the caller's own email) instead of `user_already_exists`. Data stays correct (one user, profile and company). Not tested through the app, so not verified that the app shows the duplicate-email error rather than the generic one in that race. | 8 parallel `POST /auth/v1/signup` with the same new email. | None for security (the echoed value is the caller's own). Functional note: confirm the app maps this to the intended message or generic failure; the spec accepts either only if no data is created. |
| F4 | Info locally, High if mishandled in the cloud | GoTrue accepts tokens signed with the legacy HS256 JWT secret. On the local stack that secret is the public demo value, so anyone can forge a session for any user id (4.8): B's dashboard rendered from a forged cookie. In the cloud the legacy secret is private, so this is a configuration and secret-handling matter, not an app defect. | Sign an HS256 token with `sub` = victim id and the demo secret from `supabase status`; put it in the session cookie. | Add to the pre-deploy checklist: cloud project uses asymmetric signing keys, the legacy JWT secret is not exposed or is rotated, and never reuse the local keys. |
| F5 | Info | Server Actions accept a request with no `Origin` header (Next.js default for non-browser clients). A cross-site request with a foreign `Origin` is rejected (6.7), and the session cookie is `SameSite=Lax`. | `fetch` of a captured action request without `origin`. | None. |
| F6 | Info | `service_role` retains full table rights and execute on `handle_new_user` (Supabase default). The app never uses the secret key and the Data API is off. | `information_schema.role_table_grants`, `pg_proc.proacl`. | Keep the secret key out of the app and CI logs; no change needed. |
| F7 | Info | The redirect response for `/dashboard` without a session carries a `<title>Dashboard</title>` and an empty shell, no user or company data (AUTH-FL-03 requires no dashboard content). | `curl -i /dashboard` without cookies. | None. |

## Not verified

- The Data API with PostgREST running (only its absence was observed), Realtime and Storage (not running locally).
- Confirming a pending email change through the mailed link (the pending state and mails were observed; the confirmation step was not exercised).
- A new password through `PUT /auth/v1/user` (only the same-password refusal was seen).
- The concurrent duplicate sign-up through the app's Server Action (only direct GoTrue).
- Cloud configuration (signing keys, Data API, email confirmation): deployment checklist items.
- Brute force and rate limiting: known gap, out of scope.
