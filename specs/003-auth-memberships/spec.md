# 003 — Auth and Memberships: spec

Status: **Approved** by the Product Owner on 2026-11-13, including the ratification of D1 to D4 (traceability check done, fixes applied)
Epic base commit: `da766119f21510d9b67bfc5d039cd777337e8b99` (scope check: `git diff --stat da766119f21510d9b67bfc5d039cd777337e8b99..HEAD`)
Depends on: 001-foundations, 002-platform-hardening.
Sources: `requirements.md`, `flows.md` (section 9 decisions), `wireframes.md` v1 (approved), `reviews/architect.md`, `reviews/tester.md`, `questions.md` (D1 to D7), ADR 0017, 0018, 0019, `docs/architecture.md` ("Auth and membership conventions (epic 003)").

## 1. Goal

A visitor can sign up (creating a user and their first company in one all-or-nothing step), log in, reach an empty dashboard visible only to signed-in users, and sign out. The multi-tenant data model (profiles, tenants, memberships) is laid down write-closed and RLS-protected, so invitations, roles and Stripe can be added later without restructuring existing tables or modules.

## 2. Context and users

| Actor | Description |
|-------|-------------|
| Visitor | A person with no session. |
| User | A person with a session. In this epic a user belongs to exactly one company. |

Email confirmation is disabled (Product Owner decision): sign-up signs the user in immediately and sends no email. Supabase Auth (setup and client wiring) belongs to this epic.

## 3. Scope

### In scope
- Screens: `/signup`, `/login`, `/dashboard` (empty), per the approved wireframes.
- Sign-up (user, profile, tenant, membership atomically), login, sign-out, session redirects.
- Data model: `profiles`, `tenants`, `memberships`, with RLS and write-closed grants.
- Modules `auth`, `users`, `tenants`; Supabase client factories in `src/lib/supabase/`.
- Test environment: a second Playwright project against local Supabase, `gotrue` enabled in CI, failure-injection seams.
- Config: `minimum_password_length = 8`, `enable_confirmations = false` (deliberate).

### Out of scope (reason: not requested; later epics)

| Item | Reason |
|------|--------|
| Forgot password / reset | Not requested; needs email. |
| Invitations | Later epic; the trigger function stays additive for it (AUTH-NFR-07). |
| Company switcher and default company | Later; ADR 0019 isolates the rule in one function. |
| Admin screen, payments / Stripe, roles and permissions | Later epics. |
| Social login / SSO | Not requested. |
| Profile editing; email change | Not requested; email is immutable (AUTH-FR-09). |
| Email confirmation; rejecting personal email domains | Decided out. |
| Rate limiting / lockout | Decision D6: known gap, in `backlog.md`. |
| Browser Supabase client, realtime, client-side auth listeners | Excluded by ADR 0018; reopening needs a new ADR. |
| Figma | Skipped by Product Owner decision. |
| Component tests for form logic | Only if E2E proves flaky (tester suggestion, not approved). |
| Lint rule that every `"use server"` file uses `defineAction` | Architect suggestion, not approved; review-checklist item only. |

## 4. Glossary

| Term | Definition |
|------|------------|
| Tenant | A company. `tenant` in code and database, "company" in the UI. |
| Membership | Link between a user and a tenant. N:M in the model; exactly one per user in this epic. |
| Active company | The company the dashboard shows. In this epic: the user's earliest membership, resolved only by `getActiveTenant(ctx)` (ADR 0019). |
| VerifiedContext | The server-validated user context created by `auth` from `getUser()`; passed by pages to other modules. |
| Write-closed | `authenticated` has `SELECT` only; writes happen only in `SECURITY DEFINER` functions. |

## 5. Decisions taken

| # | Decision | Record |
|---|----------|--------|
| D1 | Sign-up atomicity: `SECURITY DEFINER` trigger on `auth.users` creates profile, tenant and membership in GoTrue's transaction and validates metadata in the database. | [ADR 0017](../../docs/adr/0017-sign-up-atomicity-via-auth-trigger.md) |
| D2 | Server-only Auth; no browser Supabase client; cookies forced `httpOnly`, `SameSite=Lax`, `Secure` in production; authorization uses `getUser()`. | [ADR 0018](../../docs/adr/0018-server-only-auth-session-model.md) |
| D3 | Active company is the earliest membership via one function; amends ADR 0005. | [ADR 0019](../../docs/adr/0019-active-company-earliest-membership.md) |
| D4 | Limits: names, company and email are trimmed and counted in Unicode characters; passwords are **not** trimmed and are limited to **18 characters** (Unicode code points). First and last name 1 to 100; company 2 to 100; email at most 254; password 8 to 18 characters (Product Owner decision 2026-11-13, replacing the 72-byte rule: 18 code points are at most 72 UTF-8 bytes, so the bcrypt/GoTrue limit of 72 bytes confirmed by spike 1 can never be exceeded). In Zod and, for names and company, in the database. (Maximums taken by default.) | `docs/architecture.md` (to be aligned: password in bytes, not trimmed) |
| D5 | Second Playwright project against local Supabase; `gotrue` enabled in CI. | `docs/architecture.md` |
| D6 | No rate limiting in this epic (taken by default). | `backlog.md` |
| D7 | User with no membership or profile: platform error page on `/dashboard`. | `docs/architecture.md` |
| D8 | Sign-out is local scope: it ends this session only; other devices stay signed in (taken by default, reversible). | AUTH-FR-07 |
| D9 | Same-tenant profiles of other members are not readable in this epic (a member reads only their own profile), until the Product Owner decides otherwise (see Open points 3). Taken by default. | Section 8 |
| Q1 to Q9 | Flow decisions (clear duplicate-email error, plain redirect on expiry, company in top bar, sign-out lands on `/login`, error toast on failed sign-out, passwords cleared after failure, email trimmed and case-insensitive, empty-state block, "Log out" label). | `flows.md` section 9 |
| W1 to W5 | Wireframe open points took the recommendations (Wordmark links to `/dashboard` in the shell; focus the Alert after a form-level sign-up error; truncate long company name; no login description; hint only on first password field). | `wireframes.md` section 6 |

Taken by default (reversible): D4 maximums, D6 (no rate limiting), D8, D9.

### Delegated decisions for ratification

D1 to D7 and Q1 to Q9 were answered by the orchestrator under the Product Owner's delegation. The Product Owner ratifies D1 to D4 explicitly at spec approval:

| # | Why | How to revert |
|---|-----|---------------|
| D1 | Atomic sign-up with the fewest moving parts; also protects direct Auth calls. | New ADR superseding 0017; sign-up moves to an RPC or a compensating action; data model unchanged. Hard to reverse once users exist. |
| D2 | Smallest attack surface, one auth path. | New ADR; add a browser client and listeners. Moderate effort. |
| D3 | Simplest rule that works with one membership per user. | Replace the one function `getActiveTenant` (ADR 0019); cheap. |
| D4 | Limits protect storage and bcrypt; no limits were given. | Change the shared Zod schema and the CHECK constraints; cheap. |

Accepted trade-off (Product Owner, Q1): sign-up is an email-existence oracle. Conditions: AUTH-FR-03 and AUTH-FR-05 (duplicates detected only from the Auth error code; one fixed login message), ADR 0017 (no unique on tenant name or slug).

## 6. Functional requirements

Acceptance criteria reference the flow ACs in `flows.md` section 6 (not restated in full) and add the ACs below. AC IDs are always written in full (`AUTH-FL-nn-AC-n`) except as a range continuation (`AUTH-FL-01-AC-2 to AC-6`). New AC IDs continue each flow's numbering. `AUTH-FL-06` and `AUTH-FL-07` are not user flows: FL-06 groups cross-cutting screen ACs and FL-07 groups database-access ACs (they have no steps, stories or screens of their own).

### 6.1 Sign-up

| ID | Requirement | Acceptance criteria |
|----|-------------|---------------------|
| AUTH-FR-01 | Sign-up form with first name, last name, email, password, confirm password, company name; all required (whitespace-only counts as empty). Layout per wireframes 1. Links between sign-up and login. No email is sent (BR-14). | AUTH-FL-01-AC-1, AC-2, AC-15, AC-16, AC-21, AC-22 |
| AUTH-FR-02 | Validation: email format; password and confirmation equal; password 8 to 18 **characters** (Unicode code points; at most 72 UTF-8 bytes, so the bcrypt/GoTrue limit is never exceeded); first and last name 1 to 100; company name 2 to 100; email at most 254. Names, company and email are trimmed and counted in Unicode characters; **passwords are never trimmed**. Errors next to each field; nothing sent while client validation fails; server revalidates with the same shared schema; the public Auth endpoint also rejects bad input (database trigger, minimum password length). | AUTH-FL-01-AC-2 to AC-6, AC-8, AC-15, AC-16, AC-18, AC-19 |
| AUTH-FR-03 | An already registered email (trimmed, case-insensitive) cannot be registered again; clear error on the email field with a link to login; no data created. | AUTH-FL-01-AC-7, AC-13, AC-14 |
| AUTH-FR-04 | User, profile, tenant and membership are created together or not at all, through the trigger of ADR 0017, also when the Auth endpoint is called directly. | AUTH-FL-01-AC-9, AC-12, AC-14, AC-17, AC-19; AUTH-FL-07-AC-6 |
| AUTH-FR-10 | First and last name stored separately on the profile; the profile holds no email. | AUTH-FL-01-AC-1, AC-11, AC-17 |
| AUTH-FR-11 | Double submit: a repeated activation sends one request; a replayed or concurrent sign-up for the same email yields exactly one account. | AUTH-FL-01-AC-10, AC-14 |

New AC (sign-up, from tester draft):

| ID | Criterion |
|----|-----------|
| AUTH-FL-01-AC-12 | Atomicity per step. Given a failure injected in turn at the Auth user insert, profile insert, tenant insert and membership insert, When sign-up is submitted, Then `auth.users`, `profiles`, `tenants` and `memberships` have no row for that email, the form-level error is shown, and a second submit with the same email succeeds once the fault is removed. |
| AUTH-FL-01-AC-13 | Case and whitespace duplicate. Given `ana@x.com` is registered, When someone signs up with ` Ana@X.com `, Then the email-exists error is shown and no rows are created. |
| AUTH-FL-01-AC-14 | Concurrency. Given two sign-up requests for the same new email at the same time, When both complete, Then exactly one user, one tenant and one membership exist; the other request gets the email-exists error or the generic form-level error (GoTrue returns the same failure for a concurrent duplicate and for a trigger failure, spike 1), and a retry gets the email-exists error. |
| AUTH-FL-01-AC-15 | Whitespace-only. Given a first name, last name or company name of only spaces, When submitted, Then it is treated as empty (same error as empty) on client and server. |
| AUTH-FL-01-AC-16 | Hostile input. Given a name such as `<script>alert(1)</script>` or `Robert'); DROP TABLE`, When sign-up succeeds, Then the value is stored verbatim and shown escaped in the dashboard top bar. |
| AUTH-FL-01-AC-17 | Stored data. Given a successful sign-up, When tenant and membership are read, Then `tenants.created_by` and `memberships.user_id` equal the new user id and the tenant name equals the submitted company name. |
| AUTH-FL-01-AC-18 | Upper limits. Given first or last name of 101 characters, company name of 101, email of 255 characters, or a password of 19 characters (and each at its maximum), When submitted, Then the over-limit value is rejected with a field error (client and server) and the at-limit value is accepted. Names, company and email count Unicode characters, not UTF-16 units (emoji and combined characters). The password is counted in Unicode code points: an 18-character password (including 18 emoji) is accepted, a 19-character one (including 19 emoji) is rejected, and a password with leading or trailing spaces is sent unchanged. |
| AUTH-FL-01-AC-19 | Direct Auth endpoint. Given the public GoTrue sign-up endpoint is called directly with missing, empty or over-length `user_metadata` or a password shorter than 8 characters, When it processes the request, Then it is rejected and no user, profile, tenant or membership remains. |
| AUTH-FL-01-AC-20 | Network failure copy. Given the network request fails on sign-up (distinct from a server failure), When the failure occurs, Then the form-level Alert shows the network copy of the wireframes ("We couldn't reach the server...") and the values are kept except the passwords. |
| AUTH-FL-01-AC-21 | Link to login. Given the sign-up screen, When the visitor activates the "log in" link, Then they land on `/login`. |
| AUTH-FL-01-AC-22 | No email sent (BR-14). Given a successful sign-up or login, When the local Auth mail catcher is inspected, Then it holds no message. |

### 6.2 Login

| ID | Requirement | Acceptance criteria |
|----|-------------|---------------------|
| AUTH-FR-05 | Login with email and password. Valid: redirect to `/dashboard`. Invalid (wrong password or unknown email): one fixed message "Incorrect email or password", never forwarding Auth or database messages. Email trimmed and lowercased as in sign-up; login only requires a non-empty password (not trimmed). Links between login and sign-up. | AUTH-FL-02-AC-1 to AC-10 |

New AC (login):

| ID | Criterion |
|----|-----------|
| AUTH-FL-02-AC-7 | Given a registered `ana@x.com`, When logging in as ` ANA@x.com `, Then login succeeds (decision Q7). |
| AUTH-FL-02-AC-8 | Given a wrong password and an unknown email, When the two responses are compared, Then message, markup and focus target are identical. |
| AUTH-FL-02-AC-9 | Network failure copy. Given the network request fails on login, When the failure occurs, Then the form-level Alert shows the network copy of the wireframes and the email is kept, the password cleared. |
| AUTH-FL-02-AC-10 | Link to sign-up. Given the login screen, When the visitor activates the "sign up" link, Then they land on `/signup`. |

### 6.3 Dashboard, session, sign-out

| ID | Requirement | Acceptance criteria |
|----|-------------|---------------------|
| AUTH-FR-06 | `/dashboard` requires a verified session; without one the visitor is redirected to `/login` and no dashboard content renders, not even briefly. With a session it shows the shell, the active company name in the top bar, the `h1` "Dashboard", the empty-state block and "Log out". A loading skeleton shows while data loads; a database failure while loading shows the platform error page. | AUTH-FL-03-AC-1 to AC-7, AC-10, AC-11 |
| AUTH-FR-07 | Sign-out ends this session only (local scope: other devices stay signed in), removes the Auth cookies and lands on `/login`; a failure keeps the user on the dashboard with an error toast and a retry. | AUTH-FL-04-AC-1 to AC-6 |
| AUTH-FR-08 | Signed-in users visiting `/login` or `/signup` are redirected to `/dashboard`; query strings never produce an external redirect. During an Auth outage `/login` and `/signup` still render. | AUTH-FL-05-AC-1 to AC-5 |
| AUTH-FR-09 | The authentication email is not changeable through the app: no screen, form field or app endpoint changes it, and the profile holds no email. (GoTrue's own user-update endpoint is a known gap, see `backlog.md`.) | AUTH-FL-01-AC-11 |
| AUTH-FR-12 | The active company shown is resolved only by `getActiveTenant(ctx)` (earliest membership, tie-break `tenant_id`, since `memberships` has no `id` column). A verified user with no membership or no profile gets the platform error page. | AUTH-FL-03-AC-8, AC-9 |

New AC (session handling and dashboard; from tester draft):

| ID | Criterion |
|----|-----------|
| AUTH-FL-03-AC-4 | Given a user signed in in two tabs, When they sign out in tab 1 and reload the dashboard in tab 2, Then tab 2 redirects to `/login` (requires `getUser()` server validation). |
| AUTH-FL-03-AC-5 | Given a tampered or expired session cookie, When opening `/dashboard`, Then the visitor is redirected to `/login` and no 500 occurs. |
| AUTH-FL-03-AC-6 | Given the Auth service is unreachable, When opening `/dashboard`, Then the platform error page is shown (not a redirect, not dashboard content). On login or sign-up the same outage is the form-level error on submit. |
| AUTH-FL-03-AC-7 | Given a signed-in user, When the page is rendered, Then the dashboard layout and page verify the session themselves (the proxy is not the boundary): a request that bypasses the proxy refresh still gets no content without a valid session. |
| AUTH-FL-03-AC-8 | Given a verified user with no membership row, or no profile row, When opening `/dashboard`, Then the platform error page is shown, the event is logged, and no content leaks. |
| AUTH-FL-03-AC-9 | Given a user with the company name displayed, When the active company is resolved, Then it comes only from `getActiveTenant`; a unit test fixes the earliest-membership rule (tie-break by `tenant_id`). |
| AUTH-FL-03-AC-10 | Loading state. Given a signed-in user on a slow connection, When `/dashboard` is loading, Then the loading skeleton of the wireframes shows and no dashboard data or sign-in form flashes. |
| AUTH-FL-03-AC-11 | Database failure while loading. Given a verified user and a failing database read (injected), When opening `/dashboard`, Then the platform error page is shown and no partial content leaks. |
| AUTH-FL-04-AC-7 | Local scope. Given a user signed in on two browsers (separate sessions), When they sign out in browser 1, Then browser 2 stays signed in. |
| AUTH-FL-04-AC-5 | Given a signed-in user, When a double-click on "Log out" happens, Then exactly one sign-out request is made and the user lands on `/login`. |
| AUTH-FL-04-AC-6 | Given a successful sign-out, When the cookies are inspected, Then the Auth cookies are removed. |
| AUTH-FL-05-AC-4 | Given a signed-in user, When they open `/login?next=https://evil.example` or any query string, Then they land on `/dashboard` and no external redirect happens. |
| AUTH-FL-05-AC-5 | Given the Auth service is unreachable, When a visitor opens `/login` or `/signup`, Then the page renders (visitor treated as signed out) and the form-level error appears on submit. This supersedes the earlier wording of the FL-05 error path (now aligned in `flows.md`). |

### 6.4 Database access (AUTH-FL-07, cross-cutting ACs)

| ID | Requirement | Acceptance criteria |
|----|-------------|---------------------|
| AUTH-FR-13 | The RLS allow/deny matrix of section 8 and `public.is_tenant_member(uuid)` as the policy template. This is the detailed form of AUTH-NFR-01 (the property); the two are tested by the same ACs. | AUTH-FL-07-AC-1 to AC-7 |

| ID | Criterion |
|----|-----------|
| AUTH-FL-07-AC-1 | Given users A (tenant 1) and B (tenant 2), When A selects from `tenants`, `memberships`, `profiles` as `authenticated`, Then A sees only tenant 1, its own membership rows, and only A's own profile. |
| AUTH-FL-07-AC-2 | Given user A, When A tries to insert a membership for tenant 2 (or for tenant 1), or to update or delete any row of `tenants`, `memberships` or `profiles`, Then each is denied and no row changes. |
| AUTH-FL-07-AC-3 | Given a user with no membership, When selecting from the three tables, Then zero tenant and membership rows are returned. |
| AUTH-FL-07-AC-4 | Given an anonymous request, When any operation is attempted on any of the three tables, Then it is denied. |
| AUTH-FL-07-AC-5 | Given user A, When A inserts a tenant (with `created_by` of A or of B), Then it is denied (no client-side tenant creation). |
| AUTH-FL-07-AC-6 | Given the trigger migration, When `auth.users` receives a row with bad or missing metadata (missing, empty or whitespace-only names or company, over-length values), Then the insert fails and no user, profile, tenant or membership remains; with valid metadata all four rows exist. A test asserts the trigger exists. |
| AUTH-FL-07-AC-7 | Given the schema guard, When it runs, Then the allowlist entries for `profiles` and `memberships` exist with reasons, `tenants` and `profiles` are exempt from the `tenant_id` rule with named reasons, and no other table lacks `tenant_id`. |

### 6.5 Screens (cross-cutting)

| ID | Requirement | Acceptance criteria |
|----|-------------|---------------------|
| AUTH-FR-14 | The three screens match the approved wireframes v1 (layout, states, microcopy, focus order, per `wireframes.md`). Verified by the `ui-ux-designer` comparison at the end of the epic (recorded in `acceptance.md`), plus tests that assert the wireframe copy from one shared constants file. Accessibility and responsive behavior are covered by the ACs on the right. | AUTH-FL-06-AC-1 to AC-7; designer comparison |

New AC (cross-cutting, from tester draft):

| ID | Criterion |
|----|-----------|
| AUTH-FL-06-AC-4 | Given the three screens at 320px and 375px with a 100-character company name and a 100-character first name, When rendered, Then there is no horizontal scroll and the top bar still shows "Log out". |
| AUTH-FL-06-AC-5 | Given the mobile drawer is open, When Esc is pressed, Then it closes and focus returns to the hamburger button. |
| AUTH-FL-06-AC-6 | Given a form-level error on sign-up, When it appears, Then focus is on the Alert, both password fields are empty, and other values are kept. |
| AUTH-FL-06-AC-7 | Given any request during sign-up and login, When the server logs are inspected, Then no password value appears. |

## 7. Non-functional requirements

| ID | Requirement | Measure |
|----|-------------|---------|
| AUTH-NFR-01 | RLS enabled on all three tables, write-closed, isolation enforced in the database (ADR 0017, section 8). The matrix and `is_tenant_member` are specified in AUTH-FR-13. | AUTH-FL-07-AC-1 to AC-5 pass in `tests/db`. |
| AUTH-NFR-02 | Passwords handled only by Supabase Auth; never stored, logged or echoed in a `Result`. Session in httpOnly cookies (`SameSite=Lax`, `Secure` in production), ADR 0018. | E2E cookie assertions (HttpOnly, SameSite, no script-readable session cookie); AUTH-FL-06-AC-7; no browser Supabase client in the bundle. |
| AUTH-NFR-03 | One Zod schema shared by client and server; client files import `@/lib/zod-jitless` first. | Unit table-driven tests on the schema; E2E CSP-violation fixture (PH-AC-78) covers the new forms. |
| AUTH-NFR-04 | WCAG AA on the three screens, light and dark. | AUTH-FL-06-AC-1, AC-2 (axe, keyboard). |
| AUTH-NFR-05 | Usable at 375px and 1280px; reflow at 320px. | AUTH-FL-06-AC-3, AC-4. |
| AUTH-NFR-06 | Quality: tests for validation, RLS, atomicity and E2E sign-up and login; lint and typecheck with no errors. | Section 10; gates pass. |
| AUTH-NFR-07 | Extensibility: roles, invitations and Stripe attach as columns or new tables; the trigger function can branch on metadata for non-sign-up paths. | Review at acceptance; no change to existing tables is needed by the design (section 9). |
| AUTH-NFR-08 | Config: `minimum_password_length = 8` and `enable_confirmations = false` in the local `config.toml`, asserted as a test precondition. The cloud half (same values in every cloud project) is **deferred**: it is a pre-deploy checklist item for `docs/architecture.md` or the README, not a measure of this epic (no cloud project exists). | A test reads and asserts both values in the local `config.toml`. |

## 8. Data model and RLS (conceptual; schemas are the architect's)

```
auth.users 1---1 profiles 1---N memberships N---1 tenants
                    ^                                  |
                    +-------- tenants.created_by ------+  (nullable, ON DELETE SET NULL)
```

| Table | Columns (conceptual) | Notes |
|-------|----------------------|-------|
| `profiles` | `id` (= `auth.users.id`, FK `ON DELETE CASCADE`), `first_name`, `last_name`, `created_at`, `updated_at` | No email. CHECK on trimmed length 1 to 100. Allowlist `id-uuid-primary-key`. |
| `tenants` | `id`, `name`, `created_by` (FK `profiles(id)`, nullable, `SET NULL`), `created_at`, `updated_at` | CHECK on trimmed length 2 to 100. No unique on `name` or slug. Index on `created_by`. |
| `memberships` | `tenant_id` (FK `tenants` `CASCADE`), `user_id` (FK `profiles(id)`), `created_at`; composite PK (`tenant_id`, `user_id`) | No `role` yet (added later, removing the allowlist entries). Index on `user_id`. Allowlist `id-uuid-primary-key`, `updated-at-timestamptz`, `set-updated-at-trigger`, each with a reason. |

`set_updated_at` trigger on `profiles` and `tenants`. New schema-guard rule: `tenant_id` required on every table, exempting `tenants` (root) and `profiles` (user-scoped). Grants: `authenticated` has `SELECT` only; `anon` nothing. `handle_new_user()` has no execute grant to `authenticated` or `anon`.

**RLS allow/deny matrix.** Actors: M = member of tenant 1 (A), O = user of another tenant (B, asking about tenant 1 rows), N = authenticated with no membership, X = anonymous. Expected result for each operation on tenant 1 data:

| Table | Operation | M (own) | O (other tenant) | N (no membership) | X (anon) |
|-------|-----------|---------|------------------|-------------------|----------|
| `profiles` | select | own row only | own row only (not A's) | own row only (if any) | denied |
| `profiles` | insert / update / delete | denied | denied | denied | denied |
| `memberships` | select | own rows (`user_id = auth.uid()`) | own rows only | zero rows | denied |
| `memberships` | insert / update / delete | denied (including self-join) | denied | denied | denied |
| `tenants` | select | rows where `is_tenant_member` | rows of own tenant only | zero rows | denied |
| `tenants` | insert / update / delete | denied (including `created_by` of self or another) | denied | denied | denied |

Same-tenant profiles of other members are not readable in this epic (a company has one member); a policy for that arrives with invitations. Tests run in `tests/db` with the existing access-matrix helper: every cell above is a case.

## 9. Architecture constraints (summary; authority is the ADRs and `docs/architecture.md`)

- Sign-up: `handle_new_user()` trigger (ADR 0017). The app calls GoTrue sign-up from a Server Action; duplicates detected only from the Auth error code; failures show the form-level error with fixed copy.
- Sessions: server-only (ADR 0018). Proxy refreshes the session (may use `getClaims()`), preserves the CSP request and response headers on every recreated response, keeps excluding `/api`. Pages and actions use `getUser()`.
- Modules: `auth` (factories use, `getUser()`, `VerifiedContext`, `defineAuthedAction`, sign-up, login, sign-out actions), `users` (profile queries), `tenants` (`getActiveTenant(ctx)`, tenant queries). No module imports another; pages compose. Factories in `src/lib/supabase/`.
- Dependencies `@supabase/ssr` and `@supabase/supabase-js` are already installed; exact pins.
- Auth or database messages are never forwarded to the client.

## 10. Test approach

| Area | Level | Notes |
|------|-------|-------|
| Field rules, boundaries (7/8 characters of minimum; password 18/19 characters including a multi-byte case; names 1/2/100/101; email 254/255), trim of names, company and email, no trim of passwords, whitespace-only, Unicode counting, email normalization | Unit, `it.each` on the shared Zod schema | Assert error copy keys per field; copy comes from one shared constants file so tests assert role/label and constants. |
| `getActiveTenant` rule, error mapping (`invalid_credentials` to the fixed message, `user_already_exists` to email-exists) | Unit | AUTH-FL-03-AC-9, AUTH-FL-02-AC-8 (logic part). |
| Server rejects bypassed client (AUTH-FL-01-AC-8, AC-15, AC-16, AC-18) | Integration (call the action directly) | Field errors and zero rows; AC-16 also asserts verbatim storage. |
| Atomicity, duplicates, concurrency, no email in profile, no mail sent (AUTH-FL-01-AC-7, 9, 10, 11, 12, 13, 14, 17, 19, 22) | Integration against local Supabase through real GoTrue | Parallel sign-ups; direct GoTrue calls with bad metadata; mail catcher inspected for AC-22. |
| Session boundary (AUTH-FL-03-AC-7) | Integration | Render the layout and page with no request through the proxy (call the server functions directly with an invalid cookie) and assert no content. Mechanism named by the architect in the tasks. |
| Logged event for missing membership or profile (AUTH-FL-03-AC-8) | Integration | Assert the log entry through a log spy or captured logger output; no secrets in it. Mechanism named by the architect. |
| Trigger and RLS | `tests/db`: allow/deny matrix (section 8), trigger existence and rollback, schema-guard entries | The only job that catches RLS and grant regressions runs in CI. |
| Sign-up, login (wrong password vs unknown email: compare message and DOM), dashboard, sign-out (local scope), Back after sign-out, two-tab sign-out, redirects, `next` query string, cookie flags, loading skeleton, auth links, network failure copy | E2E, small set, production build | Second Playwright project against local Supabase; reuse auth storage state for dashboard tests; per-test user factory (unique emails, cleanup through the admin API); no shared demo user. |
| Accessibility, keyboard, 320/375/1280, drawer focus trap and Esc | E2E with `@axe-core/playwright` and existing `tests/e2e/helpers` | Light and dark. |
| Password never logged (AUTH-FL-06-AC-7) | Integration log check | |
| CSP | Existing E2E CSP-violation fixture run against the new forms | Production build (`pnpm build` + `next start`); the dev server hides it. |

**E2E environment (D5).** A second Playwright project runs against local Supabase (database and Auth); the existing no-DB project is unchanged. `gotrue` is removed from the CI reduced-stack exclusion (the full exclusion list is revisited). Auth tests add minutes to CI. Do not run two E2E runs at once (shared ports). The `enable_confirmations = false` switch is asserted as a test precondition (AUTH-NFR-08), because turning it on later changes sign-up step 5.

**Failure-injection seams.** Extend the existing fault injection (`src/lib/fault-injection.ts`, `x-fault`) so tests can force: sign-up server failure and network-style failure, login server failure, sign-out failure. Atomicity per step (AC-12) at the database level is proven in `tests/db` and integration by making each insert fail inside the real transaction (for example a temporary failing constraint per table installed by the test, not production code); the app-level form-level error is proven through the seam. The exact mechanism is for the architect in the tasks (see Open points 1).

## 11. Delivery order

Walking skeleton first, spikes before design-dependent work (epic 002 lesson). Each is a task; the task list comes after spec approval.

| Order | Slice | Outcome |
|-------|-------|---------|
| 0 | Test and CI environment | `gotrue` in the CI stack and locally; second Playwright project skeleton; `minimum_password_length = 8` (AUTH-NFR-08). Needed by the spikes. |
| 1 | **Spike 1: trigger atomicity through real GoTrue** | Confirms rollback of the Auth user on trigger failure, the exact error on trigger failure and on duplicate (`user_already_exists`), **the error for two concurrent sign-ups of the same email (it may be a generic unique violation, not `user_already_exists`; AUTH-FL-01-AC-14)**, whether GoTrue normalizes email case (`Ana@x.com` then `ana@x.com`), and the password limit (72 bytes, no trim). Findings recorded in the ADR 0017 amendment or `docs/architecture.md`. |
| 2 | **Spike 2: httpOnly cookies via `setAll`** | Confirms HttpOnly, SameSite=Lax and Secure through sign-up, login, refresh and sign-out, and CSP header preservation in the proxy. |
| 3 | **Spike 3: GoTrue rate limits** | Records which IP GoTrue limits when called from the Next server and the case of email normalization if not covered by spike 1; result goes to `backlog.md`. |
| 4 | Data layer | Migration (tables, constraints, grants, RLS, `is_tenant_member`, `handle_new_user` trigger), schema-guard changes, `tests/db` matrix and trigger tests (AUTH-FR-04, 10, 13). |
| 5 | Auth foundation | Client factories, proxy session refresh, `VerifiedContext`, `defineAuthedAction`, shared Zod schemas with limits, fault seams. |
| 6 | Thin vertical slice: sign-up, then login, then dashboard, then sign-out | Each slice with its integration and E2E tests (AUTH-FR-01 to 08, 11, 12, 14). |
| 7 | Cross-cutting | Accessibility, responsive, CSP, cookie and log checks (AUTH-FL-06). |
| 8 | Verification | Focused security verification by a fresh `tester` of RLS and authentication (README, "Verification"); then `acceptance.md`. |

**Precondition of the sign-up task (slice 6):** the `ui-ux-designer` proposes the error copy for the D4 maximums (first and last name over 100, email over 254, password over 18 characters) in the style of the wireframes, without a new wireframe; the sign-up task does not start before this copy is in the shared constants file.

Agent workflow, commits and gates follow `AGENTS.md` (one commit per task, lint, typecheck and tests green, no push by agents). `ui-ux-designer` compares the implemented screens with the approved wireframes and the design system once at the end.

## 12. Edge cases and failure states

| Case | Behavior |
|------|----------|
| Network failure on sign-up | Form-level Alert "We couldn't reach the server..."; values kept except passwords. |
| Trigger or Auth failure on sign-up | Form-level Alert "We couldn't create your account..."; nothing created; resubmit allowed. |
| Duplicate email (including case or whitespace variants, concurrent requests) | Email-field error with link to login; one account only. |
| Wrong password or unknown email on login | Identical generic Alert; focus to password; password cleared. |
| Auth outage | Protected routes (`/dashboard`): platform error page when the session cannot be verified because Auth is unreachable; an invalid or missing session redirects to `/login`. `/login` and `/signup` render the form; the form-level error appears on submit. |
| Database failure while loading the dashboard | Platform error page; no partial content. |
| Session revoked or cookie tampered | Redirect to `/login`, no message, no 500. |
| User without membership or profile | Platform error page, logged. |
| Sign-out failure | Stays on dashboard; error toast with "Try again"; "Log out" remains the retry. |
| Very long company or first name | Wraps in inputs; truncated in the top bar; no horizontal scroll. |
| Hostile input in names | Stored verbatim, rendered escaped. |
| Direct call to GoTrue with arbitrary metadata | Rejected by the database trigger; no orphan. |

## 13. Definition of done (epic)

- Flows FL-01 to FL-05 work end to end on a production build with real Supabase (Auth and database).
- Every requirement in sections 6 and 7 is met, with each AC covered by a test or an explicit acceptance check.
- RLS matrix and trigger tests pass in CI (`database-and-e2e` job with `gotrue`).
- Lint, typecheck, unit, DB and E2E tests pass; no password in logs; cookies are httpOnly.
- A new developer can start local Supabase, reset the database, sign up and reach the dashboard following the README (steps documented).
- `acceptance.md` written with evidence; `backlog.md` holds the rate-limiting gap and non-blocking findings; `specs/README.md` status updated.

## 14. Risks, assumptions and dependencies

| Item | Note |
|------|------|
| GoTrue returns a stable `user_already_exists` and a generic error when the trigger raises (assumption) | Proven in spike 1; if not stable, duplicate detection is fragile and the design returns to the architect. |
| `AFTER INSERT` trigger on `auth.users` can be created by the migration owner (assumption) | Verified locally only; no cloud project yet. |
| Trigger fires for every future user creation | Invitations and OAuth must branch on metadata and not create a company (ADR 0017). |
| GoTrue per-IP rate limits may be ineffective or collective when called from the server | Spike 3; no limiter in this epic (D6); seam is `src/proxy.ts`. |
| Enumeration oracle on sign-up | Accepted by the Product Owner (Q1) with the conditions in FR-05 and ADR 0017. |
| Passwords transit our server in Server Action bodies | Never logged or echoed; ADR 0014 body-size and origin checks apply. |
| Server Action behavior differs between dev and production build (headers, CSP, `zod-jitless`) | Tested on a production build. |
| CI time grows with GoTrue and E2E | Accepted. |
| Empty tenant remains if its last member is deleted | Accepted for the MVP; handled with account deletion. |
| Turning email confirmation on later breaks the sign-up journey | Config asserted as a test precondition. |
| Dependencies | Epics 001 and 002 (error pages, wrappers, `withRls`, CSP, fault injection, design system). |

## 15. Open points (for the Product Owner or architect; none blocks approval unless noted)

1. **Failure injection for atomicity per step (architect, in tasks).** The mechanism for forcing a failure at the profile, tenant and membership inserts inside the trigger without production-only code is not defined. Recommendation: test-installed failing constraints in `tests/db` and integration; `x-fault` only at the application layer.
2. **Copy for new limits.** Wireframes give error copy for minimums and for company 101+ ("Use 2 to 100 characters."), but not for first or last name over 100, email over 254 or password over 18 characters (D4 added these). Resolved as a precondition of the sign-up task (section 11): the `ui-ux-designer` proposes the copy, no new wireframe.
3. **Same-tenant profile visibility (the only Product Owner question).** Can a member read other members' profiles? Default (D9): no, a member reads only their own profile, because one member per company exists. Consistent with the RLS matrix; a policy for it arrives with invitations. Recommendation: keep.

## 16. Parking lot

Rate limiting (seam `src/proxy.ts`); company page showing the full name; browser Supabase client and realtime (needs a new ADR); `defineAction` lint rule for `"use server"` files; component tests for password toggle and focus handling; `import/no-restricted-paths` lint hardening noted in `docs/architecture.md` (to schedule if modules add boundary risk).

## 17. Requirement index

| Group | IDs |
|-------|-----|
| Functional | AUTH-FR-01 to AUTH-FR-14 (FR-09, FR-10 as in `requirements.md`; FR-11 to FR-14 added by this spec from approved flows and reviews) |
| Non-functional | AUTH-NFR-01 to AUTH-NFR-08 (NFR-08 added from the architect review and decision D4) |
| Flows | AUTH-FL-01 to AUTH-FL-05 are user flows. AUTH-FL-06 (cross-cutting screen ACs) and AUTH-FL-07 (database-access ACs) are AC groups only, not flows. AC IDs are written `AUTH-FL-nn-AC-n`. |
| Business rules | AUTH-BR-01 to AUTH-BR-15 (`flows.md` section 4; limits in BR-01 to BR-05 are extended by D4: name 1 to 100, email at most 254, password at most 18 characters, passwords not trimmed) |

Note on added IDs: AUTH-FR-11 to FR-14 and AUTH-NFR-08 make approved behavior (flows, reviews, D1 to D7) individually testable; they add no scope beyond it.

## 18. Change log

| Date | Change |
|------|--------|
| 2026-11-13 | Draft written by merging requirements, flows, wireframes v1, architect and tester reviews, decisions D1 to D7 and ADRs 0017 to 0019. Epic base commit recorded. |
| 2026-11-13 | Traceability fixes (F1 to F14): password limit in bytes, passwords not trimmed; FR-09 reworded (GoTrue update endpoint gap in `backlog.md`); outage behavior aligned with `flows.md` FL-05; sign-out local scope (D8); D9 and delegated-decisions section; ACs added for skeleton, DB failure, network copy, links, no email sent, `/login` during outage, local sign-out; AC IDs in full format; FR-13 tied to NFR-01; FR-14 verified by designer comparison; NFR-08 cloud half deferred; spike 1 extended; D4 copy is a sign-up task precondition; open points cleaned. |
