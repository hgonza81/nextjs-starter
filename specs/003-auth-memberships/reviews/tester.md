# Review by tester — 003 auth-memberships

## Summary

The flows are mostly testable: the Given/When/Then criteria are concrete and the boundaries (7/8 characters, 1/2/100/101) are exact. The biggest issue is the environment: the current E2E harness deliberately has no database and no Auth (`playwright.config.ts` strips `DATABASE_URL`, `tests/README.md` says "No database"), so none of the sign-up, login or dashboard acceptance criteria can run end to end today. The second is that atomicity (AUTH-FR-04) spans Supabase Auth and Postgres, so "no orphan records" is only testable if the spec defines the mechanism and a failure-injection seam.

## Concerns and gaps

- [blocker] **No E2E or CI environment with a database and Auth.** All AUTH-FL-01 to 05 criteria need real Supabase (GoTrue plus Postgres) behind a production build. Today E2E runs without DB variables and CI excludes `gotrue` from the reduced stack (`notes-from-002.md` item 7). Touches AUTH-NFR-06 and every E2E criterion. The spec and tasks must include: a DB-backed E2E project (or server) with local Supabase, `gotrue` re-enabled in CI, and a per-test user/tenant factory (unique emails, cleanup by admin API). Without this the epic cannot be verified.
- [blocker] **Atomicity is not testable as written (AUTH-FR-04, FL-01-AC-9).** "A failure during any creation step" needs (a) a defined mechanism, because the user lives in `auth.users` (GoTrue) while profile, tenant and membership live in Postgres, so one DB transaction cannot cover all four, and (b) a deterministic seam to make step N fail (the existing `x-fault` / fault-injection seam is the natural place). The spec must say what happens to an auth user created before a later step fails (compensating delete, or a DB trigger/function making everything one transaction), and the test asserts zero rows in `auth.users`, `profiles`, `tenants`, `memberships` afterwards, for each failing step.
- [important] **RLS requirements are too vague to derive tests (AUTH-NFR-01).** Only "a user only sees tenants where they have a membership" is stated. Undefined: can a user insert into `memberships` for any tenant (self-join, a cross-tenant escalation), update or delete tenants/memberships/profiles, read other members' profiles in the same tenant, or insert a `tenants.created_by` that is not themselves? Each table needs an allow/deny matrix (own tenant member, other-tenant user, member of no tenant, anonymous) for select/insert/update/delete. I would test it in `tests/db` with the existing access-matrix helper, including a check that the schema-guard allowlist entries for `profiles` and `memberships` exist and have reasons.
- [important] **Input normalization is ambiguous (Q7, AUTH-BR-01, BR-05).** Q7 says email is trimmed and case-insensitive, but not where it is enforced (app only, or also a unique index on `lower(email)` / GoTrue behavior), nor whether login normalizes the same way. Not stated: whether name and company length is counted before or after trimming (is `" a "` 1 or 3 characters?), maximum length for names and password (GoTrue and bcrypt have upper limits), and unicode/emoji length counting (characters vs UTF-16 units). These are boundary cases I would automate as table-driven unit tests on the shared Zod schema plus one integration test for `Ana@x.com` vs `ana@x.com ` duplicates; they need an answer first.
- [important] **Session and orphan-state behavior is undefined (FL-03 B, FL-05 error path, Q3).** Not specified: what "session ended or invalid" covers (expired access token with a valid refresh token, revoked session, tampered cookie), whether sign-out is local or global (other-tab/other-device sessions), and what `/dashboard` shows for a verified user who has no membership or profile (a legacy or partially failed account); Q3 needs the company name, so this state will occur. Also "if the session cannot be verified, treat as signed out" must distinguish an Auth outage (server error page, FL-03 D) from an invalid session (redirect), otherwise the two criteria contradict each other. Each needs one integration or E2E test once defined.
- [important] **Double submit and concurrency are only specified at the UI (AUTH-BR-15, FL-01-AC-10).** A disabled button is not a server guarantee. Replayed requests or two simultaneous sign-ups with the same email must yield exactly one account and one clear error on the other, with no orphans. The criterion should state this server-side outcome; the test is an integration test firing two parallel actions, plus an E2E double-click.
- [important] **Failure paths need a test seam (FL-01 D/E, FL-02-AC-5, FL-04-AC-4).** Network failure, server failure and failed sign-out cannot be produced reliably with the real stack. Playwright request interception works for network errors on Server Action posts but not for server-side creation failures. The spec should name one seam (extend the existing fault injection) so these criteria are not left as "manual". Otherwise four acceptance criteria stay unverified.
- [important] **Brute force and enumeration are unaddressed.** The generic login message (BR-10) is testable, but there is no rate limit or lockout requirement, and sign-up is a deliberate enumeration oracle (Q1, accepted). Epic 002 notes (item 12) say rate limiting is a 003 decision. At minimum the spec should state "no rate limiting in this epic" as a known gap, or add a requirement; it changes what I verify.

## Proposals

Levels (cheapest that gives confidence):

| Area | Level | Notes |
|------|-------|-------|
| Field rules, boundaries, trim, whitespace-only (BR-01 to 05) | Unit (`it.each` on the shared Zod schema) | One schema used by client and server (AUTH-NFR-03); also assert error copy keys per field |
| Server rejects bypassed client (FL-01-AC-8) | Integration (call the action directly with invalid data) | Asserts field errors and zero rows |
| Atomicity, duplicate email, concurrency, profile has no email (AC-7, 9, 10, 11) | Integration against local Supabase | Fault seam per step; parallel sign-ups |
| RLS on `profiles`, `tenants`, `memberships` | `tests/db` matrix | Allow and deny for all four actors and four operations; anon denied |
| Sign-up, login (wrong password and unknown email indistinguishable: compare message and DOM), dashboard, sign-out, Back button, redirects (FL-01 to 05) | E2E, small set | Reuse auth storage state for the dashboard tests to keep the suite fast |
| Cookie flags (httpOnly, SameSite=Lax, no password in logs, AUTH-NFR-02) | E2E assertion on cookies plus a log check in integration | Currently has no stated test |
| axe light and dark, keyboard order, 375/1280 no horizontal scroll, drawer focus trap (FL-06) | E2E with `@axe-core/playwright` and existing design helpers | Reuse `tests/e2e/helpers` |
| Whole-component logic (password toggle, focus to first invalid field, focus to Alert) | Component test only if E2E is flaky | Suggestion (not in scope unless approved) |

Wireframes and flows already contain the right copy; tests should assert on role/label and copy from one shared constants file so a copy change does not break unrelated tests.

## Questions for the client

1. How should E2E get a database and Auth?
   - Options: A) Add a second Playwright project that runs against local Supabase (and enable `gotrue` in the CI job), keeping the existing no-DB project for the rest; B) Replace the E2E server with a DB-backed one for all specs; C) Test only at integration level and skip E2E for auth (not recommended).
   - Recommendation: A, because it keeps the existing platform specs unchanged and still proves the real stack for the critical journeys.
   - Impact if undecided: no end-to-end verification of the epic; the first task will block.
2. Should rate limiting or lockout on login and sign-up be part of this epic?
   - Options: A) No, record as a known gap and backlog item; B) Basic limit at the proxy or action wrapper.
   - Recommendation: A for an MVP with email confirmation off and no public traffic yet, but write the gap down.
   - Impact if undecided: I cannot say whether brute-force checks belong in this epic's acceptance.
3. What should `/dashboard` show for a signed-in user with no membership or profile row?
   - Options: A) Treat as an error: platform error page and log; B) Treat as signed out (redirect to `/login`); C) Show the shell with the "Your company" placeholder.
   - Recommendation: A, because it signals a data-integrity bug rather than hiding it, and the atomic sign-up should make it impossible.
   - Impact if undecided: undefined behavior at an edge that the atomicity failure path can produce.
4. How are lengths and limits counted?
   - Options: A) Trim first, count Unicode characters, set maximums (for example name 100 characters, password 72 bytes or the GoTrue limit); B) Count raw input, no maximums.
   - Recommendation: A, because it matches BR-01 (spaces count as empty) and avoids a server error on very long passwords.
   - Impact if undecided: boundary tests for names and password upper limit cannot be written; very long input may surface as a generic 500.

## Risks and assumptions

- Assumption: local Supabase with GoTrue runs in CI; reduced-stack exclusion is lifted. Auth tests will add minutes to CI.
- Risk: Server Action behavior under a production build differs from dev (headers, CSP, `zod-jitless` import in client forms); the existing CSP-violation fixture should be run against the new forms.
- Risk: parallel E2E and DB tests need unique users/tenants per test; no shared "demo" user. The DB suite already runs files serially.
- Risk: email confirmation is off; turning it on later changes FL-01 step 5 and breaks the E2E sign-up journey, so the confirmation switch should be a test precondition (assert it).
- Not verified here: nothing was run; this review is text only.

## Draft acceptance cases

Cases below are additional to `flows.md` section 6 (IDs continue each flow; use as AUTH-FL-xx-AC-n additions if approved).

**AUTH-FL-01 additions**
- AC-12 (atomicity per step): Given a failure injected at each step in turn (auth user, profile, tenant, membership), When sign-up is submitted, Then `auth.users`, `profiles`, `tenants` and `memberships` have no row for that email, the form-level error is shown, and a second submit with the same email succeeds once the fault is removed.
- AC-13 (case and whitespace duplicate): Given `ana@x.com` is registered, When someone signs up with ` Ana@X.com `, Then the email-exists error is shown and no rows are created.
- AC-14 (concurrency): Given two sign-up requests for the same new email sent at the same time, When both complete, Then exactly one user, one tenant and one membership exist and the other request gets the email-exists error.
- AC-15 (whitespace-only): Given a company name or first name of only spaces, When submitted, Then it is treated as empty (same error as empty) on client and server.
- AC-16 (hostile input): Given a name such as `<script>alert(1)</script>` or `Robert'); DROP TABLE`, When sign-up succeeds, Then the value is stored verbatim and shown escaped on the dashboard top bar.
- AC-17 (stored data): Given a successful sign-up, When the tenant and membership are read, Then `tenants.created_by` and `memberships.user_id` equal the new user id, and the tenant name equals the submitted company name.

**RLS and cross-tenant (AUTH-NFR-01, new AUTH-FL-07)**
- AC-1: Given users A (tenant 1) and B (tenant 2), When A selects from `tenants`, `memberships`, `profiles` as `authenticated`, Then A sees only tenant 1, its memberships and (per the decision on same-tenant profiles) no profile of B.
- AC-2: Given user A, When A tries to insert a membership for tenant 2, or update or delete tenant 2, Then each is denied and no row changes.
- AC-3: Given a user with no membership, When selecting from the three tables, Then zero tenant or membership rows are returned.
- AC-4: Given an anonymous request, When any operation is attempted on any of the three tables, Then it is denied.
- AC-5: Given user A, When A inserts a tenant with `created_by` set to B, Then it is denied.

**AUTH-FL-02 additions**
- AC-7 (email normalization on login): Given a registered `ana@x.com`, When logging in as ` ANA@x.com `, Then login succeeds (per Q7), or the same generic error if the decision is the opposite; either way one behavior is asserted.
- AC-8 (indistinguishable): Given a wrong password and an unknown email, When the responses are compared, Then message, markup and focus target are identical.

**AUTH-FL-03 / 04 / 05 additions (session handling)**
- Given a user signed in two tabs, When they sign out in tab 1 and reload the dashboard in tab 2, Then tab 2 redirects to `/login` (FL-03 B).
- Given a tampered or expired session cookie, When opening `/dashboard`, Then the visitor is redirected to `/login` and the bad cookie does not cause a 500.
- Given the Auth service is unreachable, When opening `/dashboard`, Then the platform error page is shown, not a redirect and not dashboard content (FL-03 D versus FL-05 error path; depends on the answer to the concern above).
- Given a signed-in user, When a double-click on "Log out" happens, Then exactly one sign-out request is made and the user lands on `/login` (FL-04-AC-3).
- Given a signed-in user, When they open `/login?next=https://evil.example` or any query string, Then they land on `/dashboard` and no external redirect happens.
- Given a successful sign-out, When the cookies are inspected, Then the Auth cookies are removed.

**Cross-cutting**
- Given the three screens at 320px and 375px with a 100-character company name and a 100-character first name, When rendered, Then there is no horizontal scroll and the top bar still shows "Log out" (wireframe edge content).
- Given the mobile drawer is open, When Esc is pressed, Then the drawer closes and focus returns to the hamburger button.
- Given a form-level error on sign-up, When it appears, Then focus is on the Alert, passwords are empty, and other values are kept.
- Given any request during sign-up and login, When the server logs are inspected, Then no password value appears (AUTH-NFR-02).
