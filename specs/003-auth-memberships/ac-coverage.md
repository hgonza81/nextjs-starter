# AUTH-AC coverage and gate evidence (AUTH-T-43)

Epic 003-auth-memberships. Date: 2026-11-16. Tester: fresh instance. Tree: `main`, clean at start. Docker was up; the local stack was stopped and restarted with the exact CI stack (`pnpm db:start -x realtime,storage-api,imgproxy,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`, so `gotrue`, Kong, Postgres and the mail catcher run), then `pnpm db:reset`.

## Gate results (CI order)

| Command | Result |
|---------|--------|
| `pnpm lint` | OK, no output |
| `pnpm typecheck` | OK, no output |
| `pnpm format:check` | OK, "All matched files use Prettier code style" |
| `pnpm test` | 37 files, 803 tests passed |
| `pnpm build` | OK (route table printed, `/login`, `/signup`, `/dashboard`, proxy listed) |
| `pnpm db:reset` (clean DB, CI stack) | OK, all migrations and seed applied |
| `pnpm db:schema` then `git diff --exit-code src/db` | OK, empty diff (`DATABASE_MIGRATION_URL` set as in CI) |
| `pnpm test:db` | 18 files, 568 tests passed |
| `pnpm test:e2e`, run 1 (`CI=1`, URL and anon key read from `supabase status -o env` like CI, retries 2) | 317 passed (1.4 min), 0 flaky, 0 retried |
| `pnpm test:e2e`, run 2 (started after run 1 ended) | 317 passed (1.3 min), 0 flaky, 0 retried |
| Generator smoke (`pnpm gen:module ci-smoke && pnpm lint && pnpm typecheck`, folder removed) | OK; `src/modules` holds `auth`, `tenants`, `users` before and after; tree clean |

Notes: the exit codes of the first five commands were read from their output (the wrapper script did not record codes in zsh); none printed an error. E2E server logs print expected error lines (fault fixtures, broken-account tests); they are not failures. Informational jobs (`pnpm audit`, gitleaks) and the real CI run after push were not run here and are NOT verified.

**Flaky tests:** none across the two E2E runs (a flaky test would show as "flaky" in the CI-mode summary, since retries are on; there were none). The `set-updated-at` flake (fixed in AUTH-T-48) did not recur in `test:db`.

## Gaps and findings (reported, not fixed)

- **G1 (closed by AUTH-T-50): AUTH-FL-05-AC-5, `/login` and `/signup` render during an Auth outage.** Confirmed not covered at E2E (no seam, see the note in `tests/e2e/auth-dashboard.spec.ts`; mechanism d). Integration covers the ingredients, not the behavior: `getUser` returns `auth_unreachable` (`tests/db/auth-foundation.test.ts`, `src/modules/auth/get-user.test.ts`), and the proxy keeps answering (`src/proxy.session.test.ts`). **No test calls `redirectSignedInVisitor` (`src/app/_lib/redirect-signed-in-visitor.ts`) or the two pages with an outage**, so the rule "unreachable means render the form, no redirect, no throw" is untested. Suggested fix task: a `tests/db` test (same `stubAuthOutage` helper as `dashboard.test.ts`) that calls `redirectSignedInVisitor()` with a valid cookie and Auth unreachable and expects no redirect and no throw, next to a positive control (valid session redirects to `/dashboard`).
- **G2 (closed by AUTH-T-50): the second half of AUTH-FL-03-AC-6 / AUTH-FL-05-AC-5, "the same outage is the form-level error on submit".** Login: covered at unit level with `AuthRetryableFetchError` and a thrown client (`src/modules/auth/actions/login.test.ts`). Sign-up: there is no test that makes the Auth call itself fail at transport level (the server action takes the same non-duplicate error branch as the injected fault and the trigger failure, which are tested). Browser-side network failure copy is covered (AUTH-FL-01-AC-20, AUTH-FL-02-AC-9) but that is a different failure. Suggested: one sign-up action test with `stubAuthOutage` expecting the generic `unexpected` result with a ref and no rows.
- **G3 (AUTH-FL-03-AC-6 on `/dashboard`): covered at integration, not E2E, by design.** `/dashboard` layout and page with Auth unreachable throw the platform-error failure, not a redirect (`tests/db/dashboard.test.ts`, "Auth outage", 2 tests). Accepted limit: the test stubs `fetch` in-process, so it does not prove how Next renders the thrown error as the 500 page for this case (the error-page rendering itself is covered by epic 002 E2E and by the AC-8 and AC-11 E2E/DB cases).
- **G4 (labels, not coverage).** Several E2E titles carry AC numbers that do not match `spec.md`, so a grep by ID is misleading: in `auth-signup.spec.ts` the empty-submit test is titled AC-3/AC-4 (spec: AC-2), the whitespace-only test AC-5 (spec: AC-15), the passwords-cleared test AC-9, and the happy path "AC-1, AC-2"; in `auth-login.spec.ts` the empty and malformed tests are titled AC-3 (spec: AC-4); in `auth-dashboard.spec.ts` the signed-in redirect tests are titled AUTH-FL-05-AC-3 (spec: AC-4, with AC-3 being the signed-out visitor). The table below maps by what each test does. Recorded as a low-priority item in `backlog.md`.
- **G5 (pending checks, by design).** AUTH-FR-14 needs the designer comparison (AUTH-T-45) and AUTH-NFR-07 needs the review at acceptance (AUTH-T-46); the cloud half of AUTH-NFR-08 is deferred to the pre-deploy checklist. None of these exist yet as files.
- Not gaps (architect backlog): `connect-src` still lists the Supabase origin, `memberships` import lint selector, role/invitation note.
- Known gaps recorded in `backlog.md`, not tested by design: rate limiting, GoTrue user-update endpoint (AUTH-FR-09).

Result: no AC is without any test or named check. G1 and G2 were closed by AUTH-T-50 (`tests/db/redirect-signed-in-visitor.test.ts`, `tests/db/sign-up-atomicity.test.ts`, "Auth outage on submit"); the remaining open items are G4 (labels, backlog) and G5 (pending checks).

## Coverage table

Levels: unit (`pnpm test`), db (`tests/db`, integration and RLS against local Supabase, run by `pnpm test:db`), E2E (`pnpm test:e2e`, production build, real local Auth), config test, manual/review. "E2E" files are `tests/e2e/auth-*.spec.ts`. Titles are abridged.

### Sign-up (AUTH-FL-01)

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-FL-01-AC-1 | E2E + db | `auth-signup.spec.ts`: a valid sign-up lands on /dashboard with an httpOnly session cookie; `tests/db/handle-new-user.test.ts`: valid metadata creates exactly one profile, tenant and membership | covered |
| AUTH-FL-01-AC-2 | E2E | `auth-signup.spec.ts`: an empty submit shows each required error beside its field and sends nothing (titled AC-3, AC-4, see G4) | covered |
| AUTH-FL-01-AC-3 | E2E + unit | `auth-signup.spec.ts`: format errors (email, short password, mismatch, short company) show beside their fields and send nothing; `src/modules/auth/schemas/schemas.test.ts`: email format cases | covered |
| AUTH-FL-01-AC-4 | unit + E2E | `schemas.test.ts`: rejects 7 characters / accepts 8 characters (and 8 emoji); `auth-signup.spec.ts`: format errors test sends a 7-character password | covered |
| AUTH-FL-01-AC-5 | unit + db + E2E | `schemas.test.ts`: puts the mismatch error on the confirmation field; `tests/db/sign-up-validation.test.ts`: a mismatched confirmation reports the mismatch copy; E2E format-errors test | covered |
| AUTH-FL-01-AC-6 | unit + E2E | `schemas.test.ts` companyName cases (1 and 101 rejected, 2 and 100 accepted); E2E format errors (short company), over-limit and at-limit tests | covered |
| AUTH-FL-01-AC-7 | db + E2E | `tests/db/sign-up-atomicity.test.ts`: an already registered email gives the email-exists field error and creates nothing; the existing account keeps its tenant and membership; E2E: an already registered email shows the field error with a link to /login | covered |
| AUTH-FL-01-AC-8 | db | `tests/db/sign-up-validation.test.ts`: server rejects what the client would block (table, missing and non-string fields, mismatch) | covered |
| AUTH-FL-01-AC-9 | db + E2E | `sign-up-atomicity.test.ts`: failure at each step leaves nothing behind (4 steps) and the fault seam creates nothing; `handle-new-user.test.ts`: per-step failure injection; E2E: server failure shows the form-level alert and a retry succeeds | covered |
| AUTH-FL-01-AC-10 | db + E2E | `sign-up-atomicity.test.ts`: submitting the same data twice yields one account; E2E: a double click sends one request and creates one account | covered |
| AUTH-FL-01-AC-11 | db | `sign-up-validation.test.ts`: the profile stores first and last name and has no email column; `handle-new-user.test.ts`: profiles has no email column | covered |
| AUTH-FL-01-AC-12 | db + E2E | `sign-up-atomicity.test.ts`: failure at each step (4 steps), same data succeeds once the fault is removed; `handle-new-user.test.ts`: per-step injection, no leftover trigger; E2E: a server failure shows the alert with focus, empty passwords and kept values, then the retry succeeds | covered |
| AUTH-FL-01-AC-13 | db + E2E | `sign-up-atomicity.test.ts`: case and whitespace variants of a registered email (table) and found by lower-case form; E2E: the same email in another case and with spaces is a duplicate | covered |
| AUTH-FL-01-AC-14 | db | `sign-up-atomicity.test.ts`: concurrent sign-ups of the same new email, repeated rounds (one user, one tenant, one membership, retry gives email-exists) | covered |
| AUTH-FL-01-AC-15 | unit + db + E2E | `schemas.test.ts` whitespace-only cases; `sign-up-validation.test.ts`: whitespace-only values create no user and no tenant; E2E: whitespace-only values count as empty (titled AC-5, see G4) | covered |
| AUTH-FL-01-AC-16 | db + E2E | `sign-up-validation.test.ts`: hostile text stored verbatim and tables still exist; E2E `auth-dashboard.spec.ts`: a hostile company name is rendered as text in the top bar | covered |
| AUTH-FL-01-AC-17 | db | `sign-up-validation.test.ts`: tenant created_by, membership user_id and tenant name match; surrounding spaces trimmed; `handle-new-user.test.ts`: valid metadata and trimming | covered |
| AUTH-FL-01-AC-18 | unit + db + E2E | `schemas.test.ts` (names 100/101, email 254/255, password 18/19 with emoji and multi-byte); `sign-up-validation.test.ts` upper limits (server half, 18-emoji password signs in, padded password not trimmed); E2E over-limit and at-limit tests | covered |
| AUTH-FL-01-AC-19 | db | `sign-up-atomicity.test.ts`: direct call to the public GoTrue sign-up endpoint (table of bad cases, no residue, no echo); `handle-new-user.test.ts`: bad metadata table and header-less direct call | covered |
| AUTH-FL-01-AC-20 | E2E | `auth-signup.spec.ts`: a network failure shows the network copy, not the server copy | covered |
| AUTH-FL-01-AC-21 | E2E | `auth-signup.spec.ts`: the link under the form leads to /login | covered |
| AUTH-FL-01-AC-22 | db | `sign-up-atomicity.test.ts`: sign-up and a later login send no message to the new address, while the catcher does receive mail (positive control) | covered |

### Login (AUTH-FL-02)

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-FL-02-AC-1 | unit + db + E2E | `login.test.ts` (actions): success redirects to /dashboard; `tests/db/login.test.ts`: valid credentials set the session cookies and redirect; E2E `auth-login.spec.ts`: a valid login lands on /dashboard with hardened cookies | covered |
| AUTH-FL-02-AC-2 | unit + db + E2E | actions `login.test.ts`: invalid_credentials gives one _form error; `tests/db/login.test.ts`: a wrong password gives the form error and no session; E2E: wrong password shows the fixed alert | covered |
| AUTH-FL-02-AC-3 | unit + db + E2E | `tests/db/login.test.ts`: an unknown email gives a result identical to a wrong password; E2E: wrong password and unknown email are indistinguishable | covered |
| AUTH-FL-02-AC-4 | unit + db + E2E | `schemas.test.ts` login schema; `tests/db/login.test.ts`: invalid input never reaches Auth (table); E2E: empty submit and invalid email send nothing (titled AC-3, see G4) | covered |
| AUTH-FL-02-AC-5 | unit + db | actions `login.test.ts`: non-credentials and network-level Auth errors give unexpected, the fault seam gives unexpected; `tests/db/login.test.ts`: fault seam gives unexpected with a ref, no session, same credentials then succeed; E2E: a server failure shows the server copy and a retry succeeds | covered |
| AUTH-FL-02-AC-6 | E2E | `auth-login.spec.ts`: a wrong password clears the password, keeps the email and focuses the password field; server-failure test | covered |
| AUTH-FL-02-AC-7 | unit + db + E2E | actions `login.test.ts`: sends the email trimmed and lowercased; `tests/db/login.test.ts`: the email with spaces and upper case logs in; E2E: mixed-case email with spaces logs in | covered |
| AUTH-FL-02-AC-8 | unit + db + E2E | actions `login.test.ts` (same _form error); `tests/db/login.test.ts`: the result carries no Auth message, status or code; E2E: indistinguishable in message, markup, focus target and kept values | covered |
| AUTH-FL-02-AC-9 | E2E | `auth-login.spec.ts`: a network failure shows the network copy, keeps the email and clears the password | covered |
| AUTH-FL-02-AC-10 | E2E | `auth-login.spec.ts`: the link under the form leads to /signup | covered |

### Dashboard and session (AUTH-FL-03)

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-FL-03-AC-1 | E2E | `auth-dashboard.spec.ts`: a signed-out request for /dashboard is a redirect to /login with no dashboard markup; in the browser no served document has dashboard content; a sub-path redirects too | covered |
| AUTH-FL-03-AC-2 | E2E | `auth-dashboard.spec.ts`: shows the shell with the company name, the h1 Dashboard and the empty state | covered |
| AUTH-FL-03-AC-3 | E2E + db | `auth-dashboard.spec.ts`: an expired session whose refresh token is rejected redirects to /login; `tests/db/dashboard.test.ts`: revoked session redirects (table over layout and page) | covered |
| AUTH-FL-03-AC-4 | E2E | `auth-sign-out.spec.ts`: signing out in tab 1 makes a reload of tab 2 redirect to /login | covered |
| AUTH-FL-03-AC-5 | E2E + db | `auth-dashboard.spec.ts`: a cookie that is not a session, and a session with an altered signature, redirect to /login with no 500; expired access token with valid refresh is renewed; `tests/db/dashboard.test.ts` and `auth-foundation.test.ts`: tampered and garbage cookies | covered |
| AUTH-FL-03-AC-6 | unit + db (no E2E, by decision) | `/dashboard`: `tests/db/dashboard.test.ts` "Auth outage" (layout and page throw the error-page failure, not a redirect, tenant read never called); `auth-foundation.test.ts`: getUser reports the outage, not a sign-out; `define-authed-action` unit and db tests; `get-user.test.ts` (network, 5xx, rejected call); `src/proxy.session.test.ts` (proxy keeps responding). Login half: `login.test.ts` (unit); sign-up half: `tests/db/sign-up-atomicity.test.ts` "AUTH-FL-03-AC-6: a transport-level failure of the Auth call gives the generic error with a ref, creates nothing and sets no session" (`stubAuthOutage`) | covered (G3 is an accepted limit) |
| AUTH-FL-03-AC-7 | unit + db + E2E | `tests/db/dashboard.test.ts`: session boundary without the proxy; `auth-foundation.test.ts`: getUser without the proxy (real, tampered, garbage, revoked cookie); `src/proxy.session.test.ts`: the proxy never redirects (so it is not the boundary); E2E invalid-cookie tests | covered |
| AUTH-FL-03-AC-8 | db + E2E | `tests/db/dashboard.test.ts`: no membership and no profile each give the error outcome and exactly one log entry with no secrets; E2E: error page, one logged event, no content (both cases) | covered |
| AUTH-FL-03-AC-9 | unit + db | `src/modules/tenants/data/get-active-tenant.test.ts`: orders by created_at then tenant_id ascending, one row; `tests/db/dashboard.test.ts`: active company rule against the real database (equal created_at, lower and higher tenant_id, earlier and later membership) | covered |
| AUTH-FL-03-AC-10 | E2E | `auth-slow-dashboard.spec.ts`: while the page is slow the skeleton shows inside the shell, no page content and no sign-in form | covered |
| AUTH-FL-03-AC-11 | unit + db | `get-active-tenant.test.ts`: a database failure surfaces as an unexpected AppError; `tests/db/dashboard.test.ts`: layout and page throw and return no content when the read fails, not logged as a missing membership | covered |

### Sign-out (AUTH-FL-04)

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-FL-04-AC-1 | db + E2E | `tests/db/sign-out.test.ts`: redirects to /login and the session no longer exists in Auth; old refresh and access tokens rejected; E2E `auth-sign-out.spec.ts`: Log out lands on /login | covered |
| AUTH-FL-04-AC-2 | E2E | `auth-sign-out.spec.ts`: opening /dashboard after sign-out redirects; browser Back does not show the dashboard | covered |
| AUTH-FL-04-AC-3 | E2E | `auth-sign-out.spec.ts`: a double-click sends exactly one sign-out request | covered |
| AUTH-FL-04-AC-4 | db + E2E | `tests/db/sign-out.test.ts`: a server failure returns unexpected with a ref and keeps the session, the retry signs out; E2E: failure keeps the user on the dashboard with the toast, Log out retries, Try again retries, network failure copy | covered |
| AUTH-FL-04-AC-5 | E2E | `auth-sign-out.spec.ts`: a double-click sends exactly one sign-out request and lands on /login | covered |
| AUTH-FL-04-AC-6 | db + E2E | `tests/db/sign-out.test.ts`: the Auth cookies are removed from the response; E2E `auth-platform-guarantees.spec.ts`: sign-out expires every Auth cookie with the same flags and leaves none; `auth-sign-out.spec.ts` first test | covered |
| AUTH-FL-04-AC-7 | db + E2E | `tests/db/sign-out.test.ts`: signing out one session leaves a second session working; E2E: signing out in one browser leaves the user signed in in a second browser | covered |

### Session redirects (AUTH-FL-05)

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-FL-05-AC-1 | E2E | `auth-dashboard.spec.ts`: signed-in visitor on /login lands on /dashboard; the redirect happens before any form is served | covered |
| AUTH-FL-05-AC-2 | E2E | `auth-dashboard.spec.ts`: signed-in visitor on /signup lands on /dashboard | covered |
| AUTH-FL-05-AC-3 | E2E | Signed-out visitor sees the page: used by every `auth-login.spec.ts` and `auth-signup.spec.ts` test (all open /login or /signup signed out); no dedicated test | covered (implicit) |
| AUTH-FL-05-AC-4 | E2E | `auth-dashboard.spec.ts`: `/login?next=https://evil.example` and `/signup?next=...` land on /dashboard on this origin with no query string (origin set asserted; titled AC-3, AC-4) | covered |
| AUTH-FL-05-AC-5 | db + unit | No E2E (no seam, mechanism d). `tests/db/redirect-signed-in-visitor.test.ts`: "AUTH-FL-05-AC-5: %s renders for a visitor with a valid session cookie, with no redirect and no throw" for `redirectSignedInVisitor`, the login page and the signup page (also with no cookie), with the positive control "AUTH-FL-05-AC-1, AC-2: %s redirects to /dashboard when Auth is reachable"; `getUser` reports `auth_unreachable`: `get-user.test.ts`, `auth-foundation.test.ts`. Submit half: sign-up `sign-up-atomicity.test.ts` (outage test), login `login.test.ts` | covered |

### Cross-cutting screens (AUTH-FL-06)

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-FL-06-AC-1 | E2E | `auth-accessibility-responsive.spec.ts`: keyboard (tab order of /signup, /login, /dashboard at 1280 and 375; keyboard-only operation; errors associated with fields; visible focus) | covered |
| AUTH-FL-06-AC-2 | E2E | `auth-accessibility-responsive.spec.ts`: no axe violations on the three screens at 1280 and 375, light and dark, plus error states; `auth-slow-dashboard.spec.ts`: skeleton axe in both modes | covered |
| AUTH-FL-06-AC-3 | E2E | `auth-accessibility-responsive.spec.ts`: no horizontal scroll and usable at the listed widths (320, 375, 1280) | covered |
| AUTH-FL-06-AC-4 | E2E | `auth-accessibility-responsive.spec.ts`: /signup with 100-character names and /dashboard with 100-character first and company names have no horizontal scroll and keep Log out visible at 320 and 375 | covered |
| AUTH-FL-06-AC-5 | E2E | `auth-accessibility-responsive.spec.ts`: Escape closes the drawer and focus returns to the hamburger | covered |
| AUTH-FL-06-AC-6 | E2E | `auth-signup.spec.ts`: a server failure shows the form-level alert with focus, empty passwords and kept values; `auth-login.spec.ts`: server failure shows the server copy (login, same behavior) | covered |
| AUTH-FL-06-AC-7 | E2E | `auth-no-leakage.spec.ts`: sign-up and login (success, failure, injected failure) leave the password out of every log line, response, header, cookie and page (spec asked for an integration log check; done at E2E, which reads the real server log) | covered |

### Database access (AUTH-FL-07)

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-FL-07-AC-1 | db | `tests/db/auth-memberships-rls.test.ts`: a member sees only its own tenant, memberships and profile (4 tests) plus the select cells of the section 8 matrix | covered |
| AUTH-FL-07-AC-2 | db | `auth-memberships-rls.test.ts`: A inserting a membership for tenant 1 or 2 is denied; A updating or deleting any row is denied; no denied write changed any row | covered |
| AUTH-FL-07-AC-3 | db | `auth-memberships-rls.test.ts`: a user without membership sees no tenant or membership rows (still sees only its own profile) | covered |
| AUTH-FL-07-AC-4 | db | `auth-memberships-rls.test.ts`: anonymous is denied on every operation of the three tables (`it.each(tables)`) | covered |
| AUTH-FL-07-AC-5 | db | `auth-memberships-rls.test.ts`: no client-side tenant creation (created_by of A or B) | covered |
| AUTH-FL-07-AC-6 | db | `tests/db/handle-new-user.test.ts`: the trigger exists on auth.users, after insert, for each row; bad metadata table rejected with no residue; valid metadata creates all rows; `sign-up-atomicity.test.ts`: failure at each step | covered |
| AUTH-FL-07-AC-7 | db | `tests/db/schema-guard.test.ts`: every public table has tenant_id except tenants and profiles, exemptions with reasons; the epic 003 allowlist lists the tables and rules ADR 0012 names; the guard is proven to detect violations | covered |

### Non-functional requirements

| ID | Level | Test file and title, or named check | Status |
|----|-------|--------------------------------------|--------|
| AUTH-NFR-01 | db | `tests/db/auth-memberships-rls.test.ts`: RLS matrix, `is_tenant_member` true only for members, privilege shape of the three tables; `schema-guard.test.ts`: every table has RLS and a policy (FND-FR-22) | covered |
| AUTH-NFR-02 | unit + E2E | `src/lib/supabase/cookie-options.test.ts` (httpOnly, SameSite=Lax, Secure in production); `src/proxy.session.test.ts` (refresh keeps options, cache headers); E2E `auth-platform-guarantees.spec.ts`: cookie flags after sign-up, login, refresh and sign-out, unreadable by script, no browser Supabase client in the bundle (2 tests); `auth-no-leakage.spec.ts`: password never logged or echoed | covered |
| AUTH-NFR-03 | unit + E2E | `src/modules/auth/schemas/schemas.test.ts` (shared schema, table-driven); E2E `auth-platform-guarantees.spec.ts`: zero CSP violations on sign-up, login (including rejected login) and dashboard with the base fixture; epic 002 `csp-fixture-guard.spec.ts` proves the fixture detects violations. Import-first `@/lib/zod-jitless` rule: not asserted by a dedicated test (CSP E2E would fail on a missing import) | covered |
| AUTH-NFR-04 | E2E | see AUTH-FL-06-AC-1, AC-2 | covered |
| AUTH-NFR-05 | E2E | see AUTH-FL-06-AC-3, AC-4 | covered |
| AUTH-NFR-06 | gates | The gate table above: lint, typecheck, `test`, `test:db`, `test:e2e` all pass; `tests/e2e/auth-smoke.spec.ts` (E2E environment, user factory, mail catcher) | covered |
| AUTH-NFR-07 | review | Named check: architect final check (AUTH-T-42, findings in `backlog.md`) and review at acceptance (AUTH-T-46, `git diff` of the existing tables); `tests/db/auth-memberships-rls.test.ts` "AUTH-NFR-07: handle_new_user is not callable by clients" covers the trigger privilege only | pending review (G5) |
| AUTH-NFR-08 | config test | `tests/scripts/supabase-auth-config.test.ts`: `minimum_password_length = 8` and `enable_confirmations = false` (and the parser self-check). Cloud half deferred to the pre-deploy checklist (README, AUTH-T-41) | covered (local); cloud deferred |

### Functional requirements without their own AC (named checks)

| ID | Evidence | Status |
|----|----------|--------|
| AUTH-FR-09 | `tests/db/sign-up-validation.test.ts`: "AUTH-FR-09: no app code path changes the authentication email" (static) plus AUTH-FL-01-AC-11; GoTrue user-update gap recorded in `backlog.md` (verified by AUTH-T-44) | covered; known gap |
| AUTH-FR-14 | `ui-ux-designer` comparison (AUTH-T-45, `designer-comparison.md`, not yet written); tests assert the wireframe copy from `src/modules/auth/copy.ts` (E2E and unit import `authCopy`) | pending (G5) |
