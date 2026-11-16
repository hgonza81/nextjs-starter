# 003 - Auth and memberships: tasks

**Status:** Approved by the Product Owner 2026-11-13 (execution ordered); executing
**Spec:** [spec.md](spec.md) (Approved). IDs: `AUTH-T-NN`; requirements `AUTH-FR-NN` / `AUTH-NFR-NN`; criteria `AUTH-FL-nn-AC-n` (spec section 6 plus `flows.md` section 6). In task text `T-NN` means `AUTH-T-NN`, and a bare `AC-n` after a flow ID means that flow's criterion.
**Execution rules** (`specs/README.md`, "Task execution"): every task is run by a NEW agent with a fresh context, sequentially by default, hand-off through files only. The orchestrator updates the Status column after each task. A task that fails verification is not reopened in place: the orchestrator adds a fix task (next free ID) for a new agent and re-runs the verification.

## 0. Notes before starting

- **Common read-first for every task** (paths under `/Users/hernangonzalezbuteler/dev/nextjs-starter/`): `AGENTS.md` (English only, module boundaries, no scope beyond the spec), `specs/003-auth-memberships/spec.md` (sections named in the task), `specs/003-auth-memberships/flows.md` sections 4 (business rules), 5 (screen and state inventory) and 6 (the Given/When/Then text of every criterion not rewritten in spec section 6), `specs/003-auth-memberships/wireframes.md` (approved v1; for any screen or copy task), `docs/architecture.md` (including "Auth and membership conventions (epic 003)"), `docs/adr/README.md`, ADR 0017, 0018 and 0019 (plus any other ADR named in the task). From T-07 on also read the "Test mechanisms (epic 003)" section that T-07 adds to `docs/architecture.md`. Next.js here has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing Next code. Tasks list only what is **additional**.
- **Common rules for every task:** all files in English; add nothing the spec does not state (spec section 3 "Out of scope" is binding: no password reset, invitations, company switcher, roles, rate limiting, browser Supabase client, profile editing); single branch `main`; **exactly one local commit per completed task** (plain descriptive message, Conventional Commits suggested, task ID in the body, e.g. `Task: AUTH-T-05`), made only after `pnpm lint`, `pnpm typecheck` and every test that exists at that point pass; **no `Co-Authored-By` trailer or any mention of an AI tool; never `git push`** (only the orchestrator pushes); do not edit the Status column (the orchestrator does); the final reply lists what was done, files changed, commands run and anything left open. Documents-only tasks (architect, ui-ux-designer, product-manager) commit too and still run lint and typecheck if any file under lint scope changed.
- **Spikes (T-04, T-05, T-06):** throwaway code, not committed (notes only). The outcome is appended as a short "Spike outcome" section to the ADR named in the task, with the commands used (T-06: to `backlog.md`, as spec section 11 says). If a spike disproves its assumption, the agent stops, commits only the note and reports; the orchestrator takes the question to the Product Owner and the design returns to the architect.
- **Test levels** per criterion follow spec section 10. Build tasks include only the tests they need to pass the gates; the named test tasks write the criterion-level tests. Tests assert copy through the shared constants file (T-14), not string literals, except where a task says otherwise.
- **Test environment:** from T-01 the local and CI stack includes `gotrue` (and the mail catcher, for AUTH-FL-01-AC-22). Integration and `tests/db` tests use the real local Supabase. Test users are always created by the per-test user factory (T-03: unique emails, cleanup through the admin API); no shared demo user. Never run two E2E runs at once (shared ports).
- **E2E rules:** production build (`build` + `start`) through `scripts/e2e-server.mts` (epic 002); the new Playwright project (T-03) is the only one that has database and Auth variables; the existing no-DB project and its servers keep database variables removed; every E2E test runs under the CSP-violation fixture (PH-AC-78); server logs tee'd to `tests/.logs/` and readable with the epic 002 log-reader helper. Do not run E2E on the dev server (it hides CSP and Server Action behavior).
- **Parallelism:** default sequential. Independent tasks are marked **Independent** in the table.
- **Traceability check:** before the Product Owner approves this list, a fresh `product-manager` instance runs the check on spec + tasks.

## 1. Status table

| ID | Title | Assignee | Slice | Depends on | Status |
|----|-------|----------|-------|------------|--------|
| AUTH-T-01 | Stack: `gotrue` and mail catcher in CI and local, `config.toml` values | developer | 0 | none | done |
| AUTH-T-02 | Test: `config.toml` precondition (AUTH-NFR-08) | tester | 0 | T-01 | done |
| AUTH-T-03 | Second Playwright project, per-test user factory, mail catcher helper | tester | 0 | T-01 | done |
| AUTH-T-04 | Spike 1: trigger atomicity through real GoTrue | developer | 1 | T-01 | done |
| AUTH-T-05 | Spike 2: httpOnly cookies via `setAll`, CSP preserved by the proxy | developer | 2 | T-01 (Independent of T-04) | done |
| AUTH-T-06 | Spike 3: GoTrue rate limits and email case | developer | 3 | T-01 (Independent of T-04, T-05) | done |
| AUTH-T-07 | Architect: spike review, ADR amendments, test mechanisms | architect | 1-3 | T-04, T-05, T-06 | done |
| AUTH-T-08 | Migration: `profiles`, `tenants`, `memberships`, RLS, grants, `is_tenant_member` | developer | 4 | T-07 | done |
| AUTH-T-09 | Migration: `handle_new_user` trigger | developer | 4 | T-08 | done |
| AUTH-T-10 | Schema guard: `tenant_id` rule and allowlist entries | tester | 4 | T-08 | done |
| AUTH-T-11 | Tests: RLS allow/deny matrix | tester | 4 | T-08 (Independent of T-10) | done |
| AUTH-T-12 | Tests: trigger, rollback, per-step failure at database level | tester | 4 | T-09 | done |
| AUTH-T-13 | Architect check of the data layer | architect | 4 | T-10, T-11, T-12 | done |
| AUTH-T-14 | Shared copy constants file (wireframe copy) | developer | 5 | T-07 | done |
| AUTH-T-15 | Designer: error copy for the D4 limits | ui-ux-designer | 5 | T-14 | done |
| AUTH-T-16 | Shared Zod schemas with limits | developer | 5 | T-07, T-15 | done |
| AUTH-T-17 | Tests: schema boundaries (unit) | tester | 5 | T-16 | done |
| AUTH-T-18 | Supabase client factories and cookie options | developer | 5 | T-05, T-07 | done |
| AUTH-T-19 | Proxy session refresh with CSP preserved | developer | 5 | T-18 | done |
| AUTH-T-20 | Modules `auth`, `users`, `tenants`; `VerifiedContext`; `defineAuthedAction` | developer | 5 | T-18, T-13 | done |
| AUTH-T-21 | Failure-injection seams for sign-up, login, sign-out | developer | 5 | T-07, T-20 | done |
| AUTH-T-22 | Tests: foundation (factories, proxy, authed wrapper, seams) | tester | 5 | T-19, T-20, T-21 | done |
| AUTH-T-23 | Sign-up action | developer | 6a | T-09, T-16, T-20, T-21, T-15 | done |
| AUTH-T-24 | `/signup` screen | developer | 6a | T-23, T-15 | done |
| AUTH-T-25 | Tests: sign-up integration A (server validation, limits, stored data) | tester | 6a | T-23 | done |
| AUTH-T-26 | Tests: sign-up integration B (atomicity, duplicates, concurrency, direct Auth, no mail) | tester | 6a | T-23, T-03, T-12 | done |
| AUTH-T-27 | E2E: sign-up | tester | 6a | T-24, T-03 | done |
| AUTH-T-28 | Login action and `/login` screen | developer | 6b | T-24 | done |
| AUTH-T-29 | Tests: login unit and integration | tester | 6b | T-28 | done |
| AUTH-T-30 | E2E: login | tester | 6b | T-28, T-27 | done |
| AUTH-T-31 | `users` and `tenants` queries, `getActiveTenant` | developer | 6c | T-20, T-08 | done |
| AUTH-T-32 | `/dashboard`: guarded shell, company name, empty state, skeleton, error paths | developer | 6c | T-28, T-31 | done |
| AUTH-T-33 | Redirects for signed-in visitors on `/login` and `/signup`, outage rendering | developer | 6c | T-32 | done |
| AUTH-T-34 | Tests: dashboard unit and integration | tester | 6c | T-32 | done |
| AUTH-T-35 | E2E: dashboard, session handling, redirects | tester | 6c | T-33, T-30 | done |
| AUTH-T-36 | Sign-out action and "Log out" control | developer | 6d | T-32 | done |
| AUTH-T-37 | Tests: sign-out (integration and E2E) | tester | 6d | T-36, T-35 | done |
| AUTH-T-38 | Cross-cutting: accessibility, keyboard, responsive, drawer, focus | tester | 7 | T-37 | done |
| AUTH-T-39 | Cross-cutting: CSP fixture on the new forms, cookie flags, no browser client in the bundle | tester | 7 | T-37 (Independent of T-38) | done |
| AUTH-T-40 | Cross-cutting: no password in logs, no forwarded Auth or database messages | tester | 7 | T-37 (Independent of T-38, T-39) | done |
| AUTH-T-41 | README steps and pre-deploy checklist | developer | 7 | T-37 (Independent of T-38 to T-40) | done |
| AUTH-T-42 | Architect final check and ADR confirmation | architect | 8 | T-38, T-39, T-40, T-41 | done |
| AUTH-T-43 | Full gates, CI parity and criterion coverage map | tester | 8 | T-42 | done |
| AUTH-T-44 | Focused security verification of RLS and authentication (fresh tester) | tester | 8 | T-43 | done |
| AUTH-T-45 | Designer comparison with the approved wireframes and design system | ui-ux-designer | 8 | T-43 (Independent of T-44) | done |
| AUTH-T-46 | Final acceptance | product-manager | 8 | T-44, T-45 | done |
| AUTH-T-47 | Fix: sign-up password maximum of 18 characters (Product Owner decision, replaces the 72-byte rule) | developer | 5 | T-17 | done |
| AUTH-T-48 | Fix: flaky `set-updated-at` test (PH-AC-69) that fails the `test:db` gate | tester | 5 | T-47 | done |
| AUTH-T-49 | Fix: flaky profiles lock in E2E | tester | 5 | T-48 | done |
| AUTH-T-50 | Fix: close coverage gaps G1 and G2 | tester | 5 | T-43 | done |

Count by assignee: developer 21, tester 21, architect 3, ui-ux-designer 2, product-manager 1. Total 48 (T-47 and T-48 are fix tasks added during execution).

---

## 2. Slice 0: test and CI environment

### AUTH-T-01 Stack: `gotrue` and mail catcher in CI and local, `config.toml` values
- **Assignee:** developer
- **Goal:** local and CI Supabase run Auth, with the two settings the epic depends on.
- **Requirements:** AUTH-NFR-08, AUTH-FR-02 (password minimum); spec 10 "E2E environment (D5)", 11 (slice 0).
- **Read first:** `.github/workflows/ci.yml` (job `database-and-e2e`, the `-x` exclusion list and its comment), `supabase/config.toml`, `package.json` scripts (`db:start`), ADR 0009.
- **Do:** remove `gotrue` from the reduced-stack exclusion and revisit the full list (also keep the mail catcher running, needed for AUTH-FL-01-AC-22; keep excluded only what the epic does not need, with the comment updated); set `minimum_password_length = 8` and `enable_confirmations = false` (deliberate, with a comment) in `supabase/config.toml`; make the public Supabase variables the E2E and integration runs need real in CI (the workflow currently sets placeholders: read the local URL and keys from the started stack and pass them only to the steps that need them; secrets stay out of the log); keep the `fast` job unchanged.
- **Acceptance:** `pnpm db:start`, `pnpm db:reset` and `pnpm test:db` still pass locally with Auth up; `curl` to the local Auth health endpoint answers; the CI file is valid (`actionlint` if available, else a read-through); no other workflow change.
- **Out of scope:** tests (T-02, T-03), any Auth code.
- **Output:** `.github/workflows/ci.yml`, `supabase/config.toml`, `.env.example` only if a variable is added. Commit scope `ci(supabase)`.
- **Dependencies:** none.

### AUTH-T-02 Test: `config.toml` precondition (AUTH-NFR-08)
- **Assignee:** tester
- **Goal:** the two settings are asserted so that a later change fails a test.
- **Requirements:** AUTH-NFR-08.
- **Read first:** spec 7 (AUTH-NFR-08), 10; `supabase/config.toml`; an existing config test such as `data-api-config.test.ts` for the pattern.
- **Do:** a unit test that parses `supabase/config.toml` and asserts `minimum_password_length = 8` and `enable_confirmations = false` with a failure message explaining that turning confirmations on changes sign-up step 5. Local file only (the cloud half is a checklist item, T-41).
- **Acceptance:** gates pass; changing either value in a scratch copy makes the test fail (temporary mutation, not committed).
- **Out of scope:** cloud project settings.
- **Output:** one test file. Commit scope `test(config)`.
- **Dependencies:** T-01.

### AUTH-T-03 Second Playwright project, per-test user factory, mail catcher helper
- **Assignee:** tester
- **Goal:** E2E and integration tests can run against real local Auth with isolated users.
- **Requirements:** AUTH-NFR-06; spec 10 "E2E environment (D5)", the per-test user factory (traceability forward trace).
- **Read first:** `playwright.config.ts` (projects `deployed`, `chromium`, `design-gate-off`; `webServer` entries and ports), `scripts/e2e-server.mts`, `tests/e2e/helpers/` (fixtures, log reader, CSP fixture), `tests/utils/README.md`, `.gitignore`.
- **Do:** a new Playwright project (name `auth`) on the next free port offset of `E2E_PORT`, started through `scripts/e2e-server.mts` on a production build, with the database and Supabase variables set only for this server (existing servers unchanged); helpers: user factory (create a confirmed user and its company through the real sign-up path or the admin API, unique email per test, cleanup through the admin API, returns credentials), auth storage-state helper (sign in once per worker or per test, reused by dashboard tests), mail catcher reader (list and clear messages); one smoke test that creates and deletes a user. The base CSP-violation fixture applies to the new project.
- **Acceptance:** `pnpm test:e2e` runs both groups and passes on the production build; the smoke test leaves no user behind; the no-DB servers still have no database variables.
- **Out of scope:** sign-up, login or dashboard tests (slices 6a to 6d), seams.
- **Output:** `playwright.config.ts`, `tests/e2e/helpers/*`, `tests/e2e/auth-smoke.spec.ts`, test README note. Commit scope `test(e2e)`.
- **Dependencies:** T-01.

---

## 3. Spikes 1 to 3

### AUTH-T-04 Spike 1: trigger atomicity through real GoTrue
- **Assignee:** developer
- **Goal:** prove or disprove the sign-up design of ADR 0017 before building on it.
- **Requirements:** AUTH-FR-04, 02, 03, 11 (de-risking); AUTH-FL-01-AC-12, AC-14, AC-18, AC-19.
- **Read first:** spec 11 (spike 1 row), 14; ADR 0017; `supabase/migrations/` (latest), `tests/utils/` (database harness).
- **Do (throwaway SQL and scripts, not committed):** with a scratch `AFTER INSERT` trigger on `auth.users` and real GoTrue sign-up calls (`POST /auth/v1/signup`), record: (1) the user is rolled back when the trigger raises, and the exact status and error code returned for a trigger failure; (2) the exact error for a duplicate email (`user_already_exists`?); (3) the error for two concurrent sign-ups of the same new email (may be a generic unique violation, not `user_already_exists`) and a safe way to map it; (4) whether GoTrue normalizes email case (`Ana@x.com` then `ana@x.com`); (5) the password limit: 72 bytes accepted, 73 rejected, a short multi-byte password over 72 bytes, leading and trailing spaces kept unchanged; (6) that a migration owner can create the trigger on `auth.users` and that `SECURITY DEFINER` with `search_path = ''` works from it.
- **Acceptance:** "Spike outcome" section appended to ADR 0017 with one line per item (result, evidence command, consequence for the design, error codes the app must map); no throwaway code left in the tree. If (3) or (2) is not stable, stop and report.
- **Out of scope:** production code, tests, any ADR change other than the appended section.
- **Output:** edited `docs/adr/0017-sign-up-atomicity-via-auth-trigger.md`. Commit scope `docs(adr)`.
- **Dependencies:** T-01.

### AUTH-T-05 Spike 2: httpOnly cookies via `setAll`, CSP preserved by the proxy
- **Assignee:** developer
- **Goal:** prove the cookie flags and header preservation of ADR 0018.
- **Requirements:** AUTH-NFR-02, AUTH-FR-06, 07 (de-risking); spec 11 (spike 2 row).
- **Read first:** ADR 0018, ADR 0014; `src/proxy.ts`, `src/lib/csp.ts` (or the CSP builder named in ADR 0014); installed `@supabase/ssr` and `@supabase/supabase-js` versions and their docs in `node_modules`.
- **Do (throwaway):** a scratch server client whose `setAll` forces `httpOnly`, `SameSite=Lax` and `Secure` in production, wired into a scratch action and into the proxy; on `build` + `start` record the `Set-Cookie` flags after sign-up, login, a token refresh and sign-out (removal); confirm that the session survives a refresh and that the CSP request and response headers (including the nonce) survive every response the proxy recreates when it refreshes cookies; confirm `getClaims()` versus `getUser()` behavior and that the proxy keeps excluding `/api`; note how `Secure` behaves on `http://localhost`.
- **Acceptance:** "Spike outcome" section appended to ADR 0018 (flags per event, the exact `setAll` shape to use, proxy recreation caveats, `Secure` on localhost and what E2E may assert, consequence for the design); no throwaway code left.
- **Out of scope:** production code, tests.
- **Output:** edited `docs/adr/0018-server-only-auth-session-model.md`. Commit scope `docs(adr)`.
- **Dependencies:** T-01.

### AUTH-T-06 Spike 3: GoTrue rate limits and email case
- **Assignee:** developer
- **Goal:** record which IP GoTrue limits when called from the Next server, and the email case result if spike 1 did not cover it.
- **Requirements:** decision D6 (backlog only); spec 11 (spike 3 row), 14.
- **Read first:** spec 5 (D6), 14; `supabase/config.toml` (`[auth.rate_limit]`); `specs/003-auth-memberships/backlog.md`; the Spike outcome of ADR 0017 when it exists.
- **Do (throwaway):** call GoTrue sign-in and sign-up repeatedly from a scratch Next server with different forwarded client IPs, and directly; record which limit triggers (per-IP, per-email, global), what IP GoTrue sees (the server's or the visitor's), and the error code returned; confirm the email case behavior only if T-04 did not.
- **Acceptance:** findings appended to `specs/003-auth-memberships/backlog.md` under the rate-limiting entry (result, evidence command, seam `src/proxy.ts`); no limiter built; no throwaway code left.
- **Out of scope:** any limiter, config change, production code.
- **Output:** edited `specs/003-auth-memberships/backlog.md`. Commit scope `docs(specs)`.
- **Dependencies:** T-01.

### AUTH-T-07 Architect: spike review, ADR amendments, test mechanisms
- **Assignee:** architect
- **Goal:** turn the spike outcomes into settled decisions and name the test mechanisms the tasks depend on.
- **Requirements:** AUTH-FR-04, 06, 11, 13; AUTH-NFR-02, 03, 06; spec 15 (open point 1), 10 (mechanisms "named by the architect").
- **Read first:** the three spike outcomes (ADR 0017, ADR 0018, `backlog.md`); spec 8, 9, 10, 11, 15; `docs/architecture.md` "Auth and membership conventions (epic 003)"; `src/lib/fault-injection.ts`; `tests/utils/`.
- **Do:** confirm or amend ADRs 0017 and 0018 (error codes the app maps, duplicate and concurrent-duplicate detection, cookie `setAll` shape); align `docs/architecture.md` with D4 (password 8 to 72 bytes, never trimmed; the cloud `config.toml` half moves to a pre-deploy checklist); add a section "Test mechanisms (epic 003)" fixing: (a) per-step atomicity at profile, tenant and membership inserts without production-only code (test-installed failing constraints in `tests/db` and integration), and the application-level seam; (b) how the session-boundary criterion AUTH-FL-03-AC-7 is tested (server functions called with no proxy and an invalid cookie); (c) how the logged event of AUTH-FL-03-AC-8 and the password-never-logged check are asserted (log capture mechanism); (d) how an Auth outage (AUTH-FL-03-AC-6, AUTH-FL-05-AC-5) and a failing database read (AUTH-FL-03-AC-11) are forced; (e) the network-failure mechanism (client-side request abort versus seam); (f) how modules are checked not to import each other. Findings returned as a short list; if a spike disproved an assumption, say what returns to the Product Owner.
- **Acceptance:** ADRs and `docs/architecture.md` consistent with the spike results; each of (a) to (f) has one named mechanism; no unresolved must-fix.
- **Out of scope:** code changes, product scope.
- **Output:** edited ADRs, `docs/architecture.md`. Commit scope `docs(adr)`.
- **Dependencies:** T-04, T-05, T-06.

---

## 4. Data layer

### AUTH-T-08 Migration: `profiles`, `tenants`, `memberships`, RLS, grants, `is_tenant_member`
- **Assignee:** developer
- **Goal:** the write-closed, RLS-protected tables.
- **Requirements:** AUTH-FR-13, 10, 09; AUTH-NFR-01, 07.
- **Read first:** spec 8 (tables, matrix); ADR 0017, 0012, 0005 and 0019; `docs/architecture.md` "Database conventions" and the epic 003 conventions; `supabase/migrations/`; `src/db/`; `tests/utils/schema-guard.ts`.
- **Do:** one migration creating the three tables as in spec section 8 (names, FKs with explicit `ON DELETE`, trimmed-length CHECKs for names and company, indexes on `memberships.user_id` and `tenants.created_by`, composite PK on `memberships`, no email on `profiles`, no unique on tenant name); `set_updated_at` trigger on `profiles` and `tenants`; RLS enabled with the policies of the matrix; `public.is_tenant_member(uuid)` as the policy template for `tenants`; grants: `authenticated` `SELECT` only, `anon` nothing; regenerate the Drizzle schema (`pnpm db:schema`).
- **Acceptance:** `pnpm db:reset`, `pnpm db:schema` leave `git diff src/db` consistent with the commit; existing `test:db` still passes; lint and typecheck pass.
- **Out of scope:** the sign-up trigger (T-09), the schema-guard changes (T-10), tests beyond the gates (T-10 to T-12), a `role` column, any policy for other members' profiles (D9).
- **Output:** migration, `src/db/schema/*`. Commit scope `feat(db)`.
- **Dependencies:** T-07.

### AUTH-T-09 Migration: `handle_new_user` trigger
- **Assignee:** developer
- **Goal:** user, profile, tenant and membership are created together or not at all.
- **Requirements:** AUTH-FR-04, 02, 10; AUTH-NFR-07.
- **Read first:** spec 6.1 (AC-12, AC-17, AC-19), 6.4 (AUTH-FL-07-AC-6), 8; ADR 0017 including its spike outcome; the migration from T-08.
- **Do:** `public.handle_new_user()` as `SECURITY DEFINER`, `search_path = ''`, owned by `postgres`, no execute grant to `authenticated` or `anon`, and an `AFTER INSERT` trigger on `auth.users`; it validates `user_metadata` in the database (first name, last name and company: present, trimmed length within D4 limits, whitespace-only rejected) and raises on bad input; it inserts profile, tenant (`created_by` = new user) and membership; it reads metadata keys by name so a later invitation path can branch without a schema change.
- **Acceptance:** a scratch GoTrue call with valid metadata creates all four rows; with bad or missing metadata no row remains; `pnpm db:reset`, `pnpm db:schema` stay consistent; gates pass.
- **Out of scope:** invitation branching, tests (T-12), app code.
- **Output:** migration. Commit scope `feat(db)`.
- **Dependencies:** T-08.
- **Note added after T-07:** trigger metadata keys are `first_name`, `last_name`, `company_name`; the T-03 user factory (`tests/e2e/helpers/auth-users.ts`) sends only `company_name`, so update it in this task's commit (add default first and last names). `handle_new_user` raises only fixed, value-free messages (see `docs/architecture.md` "Test mechanisms (epic 003)" and ADR 0017 amendment).

### AUTH-T-10 Schema guard: `tenant_id` rule and allowlist entries
- **Assignee:** tester
- **Goal:** the convention guard knows the epic 003 tables and rejects any other table without `tenant_id`.
- **Requirements:** AUTH-FR-13; AUTH-FL-07-AC-7.
- **Read first:** spec 6.4 (AUTH-FL-07-AC-7), 8; ADR 0012 ("Expected exceptions in epic 003"); `tests/utils/schema-guard.ts`, `tests/db/schema-guard.test.ts`.
- **Do:** add the rule "`tenant_id` required on every `public` table" exempting `tenants` (root) and `profiles` (user-scoped) with named reasons; add `CONVENTION_ALLOWLIST` entries with reasons for `profiles` (`id-uuid-primary-key`) and `memberships` (`id-uuid-primary-key`, `updated-at-timestamptz`, `set-updated-at-trigger`); guard-of-the-guard tests: a fixture table without `tenant_id` is reported, the exempt tables are not, each allowlist entry exists with a reason and no unused entry remains.
- **Acceptance:** `pnpm test:db` passes (twice in a row); the three tables pass the guard with only the listed exceptions.
- **Out of scope:** production code (report defects).
- **Output:** guard and its tests. Commit scope `test(db)`.
- **Dependencies:** T-08.

### AUTH-T-11 Tests: RLS allow/deny matrix
- **Assignee:** tester
- **Goal:** every cell of the spec section 8 matrix is a test.
- **Requirements:** AUTH-FR-13; AUTH-NFR-01; AUTH-FL-07-AC-1 to AC-5.
- **Read first:** spec 6.4, 8 (matrix); `tests/db/` existing access-matrix helper and tests; `src/db/rls.ts`.
- **Do:** with the existing access-matrix helper, one case per cell: actors M, O, N, X; tables `profiles`, `memberships`, `tenants`; operations select, insert, update, delete (including self-join membership insert, tenant insert with `created_by` of A or B, update and delete denied); `anon` denied everywhere; `is_tenant_member` true only for members; no execute grant on `handle_new_user` for `authenticated` or `anon`.
- **Acceptance:** `pnpm test:db` passes, twice in a row; each cell and each of AC-1 to AC-5 is a named test; mutation check by temporarily widening one policy (not committed) fails the matching test.
- **Out of scope:** production code (report defects), the trigger (T-12).
- **Output:** test files. Commit scope `test(db)`.
- **Dependencies:** T-08.

### AUTH-T-12 Tests: trigger, rollback, per-step failure at database level
- **Assignee:** tester
- **Goal:** prove the trigger and atomicity at database level.
- **Requirements:** AUTH-FR-04, 10; AUTH-FL-07-AC-6; AUTH-FL-01-AC-11, AC-12 (database half), AC-17.
- **Read first:** spec 6.1, 6.4, 8; the "Test mechanisms (epic 003)" section (item a); ADR 0017 spike outcome; `tests/utils/`.
- **Do:** `tests/db` cases: the trigger exists on `auth.users`; valid metadata creates exactly four rows with `created_by`, `user_id` and tenant name as submitted (AC-17); missing, empty, whitespace-only and over-length names or company make the insert fail with no user, profile, tenant or membership left (AC-6); `profiles` has no email column (AC-11); a failing constraint installed by the test (temporary, removed in teardown) on each of profile, tenant and membership inserts rolls back all rows and leaves the email reusable once removed (AC-12 database half).
- **Acceptance:** `pnpm test:db` passes twice in a row and leaves no temporary constraint behind; each AC listed has a named test.
- **Out of scope:** application-level failure (T-26, T-27), production code.
- **Output:** test files. Commit scope `test(db)`.
- **Dependencies:** T-09.

### AUTH-T-13 Architect check of the data layer
- **Assignee:** architect
- **Goal:** migrations match ADR 0017, 0012 and the matrix.
- **Requirements:** AUTH-FR-13, 04, 10; AUTH-NFR-01, 07.
- **Read first:** both migrations, the Drizzle schema, T-10 to T-12 tests, ADR 0017 (with spike outcome), ADR 0012.
- **Do:** review grants, `search_path`, `SECURITY DEFINER` ownership, policy recursion, missing indexes, FK `ON DELETE`, trigger extensibility for invitations; confirm or amend ADR 0017 and ADR 0012 ("Expected exceptions"); list findings in the reply (defects return as fix tasks added by the orchestrator).
- **Acceptance:** ADRs consistent with the migrations; no unresolved must-fix.
- **Out of scope:** code changes.
- **Output:** edited ADRs if needed. Commit scope `docs(adr)`.
- **Dependencies:** T-10, T-11, T-12.

---

## 5. Auth foundation

### AUTH-T-14 Shared copy constants file (wireframe copy)
- **Assignee:** developer
- **Goal:** one file holds all user-facing copy of the three screens so tests and screens read the same strings.
- **Requirements:** AUTH-FR-14; spec 10 (tests assert copy from one constants file).
- **Read first:** `wireframes.md` (all copy: labels, hints, errors, alerts, empty state, toasts, network and server failure copy, "Incorrect email or password", "Log out"), spec 6.5.
- **Do:** a constants module under the folder ADR 0018 or `docs/architecture.md` names for auth copy (importable from client and server, no `server-only`), keyed by screen and field, with the wireframe strings verbatim and no key for the D4 over-limit messages yet (T-15 adds them).
- **Acceptance:** gates pass; every string in `wireframes.md` microcopy appears once in the file; nothing outside the wireframes is added.
- **Out of scope:** the D4 error copy (T-15), screens, schemas.
- **Output:** constants file. Commit scope `feat(auth)`.
- **Dependencies:** T-07.

### AUTH-T-15 Designer: error copy for the D4 limits
- **Assignee:** ui-ux-designer
- **Goal:** the precondition of the sign-up task: copy for limits the wireframes do not cover.
- **Requirements:** AUTH-FR-02; AUTH-FL-01-AC-18; spec 11 (precondition of the sign-up task), 15 (open point 2).
- **Read first:** `wireframes.md` (existing error copy style: "Use 2 to 100 characters."), spec 5 (D4), 6.1 (AC-18); `docs/design-system.md` (copy and tone); the constants file from T-14.
- **Do:** propose and add to the constants file, in the style of the wireframes and without a new wireframe: first and last name over 100, email over 254, password over 72 bytes (the message must not say "characters" for the password). Record the four strings and where each shows in one short note at the end of `wireframes.md` section 6 or in the constants file comment.
- **Acceptance:** four keys exist in the constants file, consistent with neighbors; no layout, component or token change.
- **Out of scope:** screens, new wireframes, any other copy.
- **Output:** constants file edit. Commit scope `docs(design)`.
- **Dependencies:** T-14. The sign-up tasks T-23 and T-24 do not start before this.

### AUTH-T-16 Shared Zod schemas with limits
- **Assignee:** developer
- **Goal:** one schema for client and server.
- **Requirements:** AUTH-FR-02, 05; AUTH-NFR-03; decision D4.
- **Read first:** spec 5 (D4), 6.1 (AUTH-FR-02, AC-15, AC-18), 6.2 (AUTH-FR-05); ADR 0011 and 0014 (`zod-jitless` rule); `src/lib/zod-jitless.ts`, `src/lib/errors.ts` (`fieldErrorsFromZod`); the constants file.
- **Do:** sign-up and login schemas: first and last name trim, 1 to 100 Unicode characters; company trim, 2 to 100; email trim, lowercase, valid format, at most 254; password 8 to 18 characters (Unicode code points; amended by T-47), never trimmed; confirmation equal to password (error on the confirmation field); login: email as above, password only non-empty (not trimmed); whitespace-only is empty; error messages are constants keys from T-14 and T-15; client files import `@/lib/zod-jitless` first.
- **Acceptance:** gates pass; scratch parse of boundary values behaves as D4.
- **Out of scope:** actions, forms, tests (T-17).
- **Output:** schema files in the `auth` module or `src/lib` as the architect's section names. Commit scope `feat(auth)`.
- **Dependencies:** T-07, T-15.

### AUTH-T-17 Tests: schema boundaries (unit)
- **Assignee:** tester
- **Goal:** table-driven boundary tests of the shared schemas.
- **Requirements:** AUTH-FR-02, 05; AUTH-NFR-03, 06; AUTH-FL-01-AC-15, AC-18.
- **Read first:** spec 10 (first row), 6.1 (AC-15, AC-18); the schemas and constants file.
- **Do:** `it.each` cases: password 7/8 characters, 18/19 characters (including 18 and 19 emoji), a 19-emoji password rejected, leading and trailing spaces kept unchanged; names 0/1/100/101 and whitespace-only; company 1/2/100/101; email 254/255, format, trim and lowercase; Unicode characters counted not UTF-16 units (emoji, combined characters); confirmation mismatch; login accepts any non-empty password; each case asserts the constants key per field.
- **Acceptance:** gates pass; deleting a limit makes a case fail (temporary mutation).
- **Out of scope:** production code (report defects), server-side tests (T-25).
- **Output:** test file. Commit scope `test(auth)`.
- **Dependencies:** T-16.

### AUTH-T-18 Supabase client factories and cookie options
- **Assignee:** developer
- **Goal:** the only way to create a Supabase client in the app.
- **Requirements:** AUTH-NFR-02; ADR 0018 decision D2.
- **Read first:** ADR 0018 with spike outcome (T-05); `src/lib/env.ts`, `src/lib/env.server.ts`; installed `@supabase/ssr` docs; `docs/architecture.md` (module boundaries, C10).
- **Do:** `src/lib/supabase/` with a server client factory for Server Components, Actions and the proxy, using `getAll` and `setAll` with cookie options forced `httpOnly`, `SameSite=Lax`, `Secure` in production as the spike outcome shows; no browser client; no service-role key in the app.
- **Acceptance:** gates pass; the lint rules (f) and module boundaries still pass; no `createBrowserClient` anywhere in `src`.
- **Out of scope:** proxy (T-19), `VerifiedContext` (T-20), tests (T-22).
- **Output:** `src/lib/supabase/*`. Commit scope `feat(auth)`.
- **Dependencies:** T-05, T-07.
- **Note added after T-07:** also make the one `playwright.config.ts` change decided in `docs/architecture.md` (build-time inlining): the first web server, whose command runs `pnpm build`, receives the real values from `resolveLocalSupabase()` instead of placeholders; assert it with the auth smoke test.

### AUTH-T-19 Proxy session refresh with CSP preserved
- **Assignee:** developer
- **Goal:** sessions refresh in the proxy without losing the CSP.
- **Requirements:** AUTH-NFR-02, AUTH-FR-06; AUTH-FL-03-AC-7 (the proxy is not the boundary).
- **Read first:** ADR 0018 and 0014 with spike outcomes; `src/proxy.ts`; the factories (T-18); PH-AC-78 fixture.
- **Do:** extend `src/proxy.ts` to refresh the session (may use `getClaims()`), preserving the CSP request and response headers on every response it recreates; keep excluding `/api`; the proxy makes no authorization decision and does no redirect for auth.
- **Acceptance:** gates pass; existing CSP tests still pass; a scratch signed-in request keeps the nonce and the session cookie.
- **Out of scope:** page guards (T-32), tests (T-22), rate limiting.
- **Output:** `src/proxy.ts`. Commit scope `feat(auth)`.
- **Dependencies:** T-18.

### AUTH-T-20 Modules `auth`, `users`, `tenants`; `VerifiedContext`; `defineAuthedAction`
- **Assignee:** developer
- **Goal:** the module skeletons and the verified user context.
- **Requirements:** AUTH-FR-06, 12; AUTH-NFR-02, 06; spec 9.
- **Read first:** ADR 0018, 0015; `src/lib/action.ts` (`defineAction`), `src/lib/errors.ts`; `scripts/gen-module.mts` and `docs/architecture.md` C1; module boundary lint rules.
- **Do:** generate the three modules with `pnpm gen:module`; in `auth`: `getUser()` wrapper that validates with Auth and returns a `VerifiedContext` or a distinguishable "no session" versus "Auth unreachable" outcome (an outage is never "signed out"), and `defineAuthedAction` on top of `defineAction` (no session gives `forbidden`/redirect per ADR 0015, context passed to the handler); public API through each module's `index.ts` only; no module imports another.
- **Acceptance:** gates pass; boundary lint passes; the sample files generated by `gen:module` contain no business sample.
- **Out of scope:** queries (T-31), sign-up, login and sign-out actions, tests (T-22).
- **Output:** `src/modules/{auth,users,tenants}/*`. Commit scope `feat(auth)`.
- **Dependencies:** T-18, T-13.
- **Note added after T-07:** also add the ESLint override on `src/modules/**` forbidding `@/modules` and `@/modules/**` imports, with a lint fixture pair (mechanism (f) in `docs/architecture.md`).
- **Note added after T-14:** the copy constants live in `src/modules/auth/copy.ts` (no `index.ts` existed yet); re-export `authCopy` from the `auth` module `index.ts` so other modules and tests import it through the public API.

### AUTH-T-21 Failure-injection seams for sign-up, login, sign-out
- **Assignee:** developer
- **Goal:** tests can force the failures the criteria need, with no production-only code path.
- **Requirements:** AUTH-FR-01, 05, 07; AUTH-FL-01-AC-12, AC-20, AUTH-FL-02-AC-9, AUTH-FL-04-AC-3 (failed sign-out), AUTH-FL-03-AC-6, AC-11.
- **Read first:** spec 10 ("Failure-injection seams"); the "Test mechanisms (epic 003)" section (items a, d, e); `src/lib/fault-injection.ts`, `src/app/design/errors/`, PH-FR-23.
- **Do:** extend the existing seam (gated by `DESIGN_PAGE_ENABLED`, active only with an `x-fault` header value per case, no-op otherwise, never active in production) for: sign-up server failure, login server failure, sign-out failure, plus the cases item (d) and (e) assign to the seam (Auth outage, failing database read). Expose the gate logic as unit-testable functions. Per-step insert failures are not seams (test-installed constraints, T-12, T-26).
- **Acceptance:** with the flag off every seam is a no-op; with the flag and header the named failure occurs; gates pass.
- **Out of scope:** the actions that call the seam (T-23, T-28, T-36), tests (T-22).
- **Output:** `src/lib/fault-injection.ts` and fixture edits. Commit scope `feat(lib)`.
- **Dependencies:** T-07, T-20.

### AUTH-T-22 Tests: foundation (factories, proxy, authed wrapper, seams)
- **Assignee:** tester
- **Goal:** unit and integration tests of the foundation.
- **Requirements:** AUTH-NFR-02, 06; AUTH-FR-06; AUTH-FL-03-AC-5, AC-7.
- **Read first:** spec 6.3, 10; the "Test mechanisms (epic 003)" section (b, d); T-18 to T-21 code.
- **Do:** unit: cookie options forced (`httpOnly`, `SameSite=Lax`, `Secure` in production); `getUser()` outcomes (valid, tampered or expired cookie gives "no session" and no throw, Auth unreachable gives the outage outcome); `defineAuthedAction` rejects without a session and passes the context with one; seam gates are no-ops when the flag is off; proxy: CSP headers preserved on a recreated response and `/api` excluded. Integration: with a real session cookie and with an invalid one, the server functions return content or nothing without going through the proxy (the proxy is not the boundary, AC-7 mechanism b).
- **Acceptance:** gates pass; each listed behavior is a named test.
- **Out of scope:** production code (report defects), E2E.
- **Output:** test files. Commit scope `test(auth)`.
- **Dependencies:** T-19, T-20, T-21.
- **Note added after T-19:** also test that the proxy never fails the request when Auth is unreachable (mock `getClaims()` rejecting and returning an error): the response is still produced with the CSP and no auth cookie change.

---

## 6. Vertical slices

### 6a. Sign-up

### AUTH-T-23 Sign-up action
- **Assignee:** developer
- **Goal:** the server side of sign-up: validate, call GoTrue, map errors.
- **Requirements:** AUTH-FR-02, 03, 04, 10, 11; AUTH-NFR-02, 03.
- **Read first:** spec 5 (D4), 6.1 (all rows and AC-7 to AC-19), 9, 12; ADR 0017 with spike outcome (error codes, concurrent duplicate); ADR 0015 (`defineAction`); flows FL-01; the constants file (with T-15 copy), schemas (T-16).
- **Do:** `signUp` Server Action in `auth` built on `defineAction` with the shared schema (server revalidation, `validation` with field errors); calls GoTrue sign-up with names and company in `user_metadata`; signs the user in (confirmation is off); duplicate detected only from the Auth error code (including the concurrent case the spike names) giving the email-field error; every other Auth or database failure gives the fixed form-level error ("We couldn't create your account..."), never forwarding Auth or database messages; passwords never logged or returned; honors the sign-up fault seam; redirects to `/dashboard` on success.
- **Acceptance:** gates pass; a scratch call creates the four rows and a session; a bad input creates nothing.
- **Out of scope:** the screen (T-24), tests (T-25, T-26), rate limiting, email sending.
- **Output:** `src/modules/auth/*`. Commit scope `feat(auth)`.
- **Dependencies:** T-09, T-15, T-16, T-20, T-21.

### AUTH-T-24 `/signup` screen
- **Assignee:** developer
- **Goal:** the sign-up form per the approved wireframes.
- **Requirements:** AUTH-FR-01, 02, 03, 11, 14; AUTH-NFR-03, 04, 05.
- **Read first:** `wireframes.md` section for `/signup` (layout, states, focus order, W2 and W4 decisions); spec 6.1 (AC-1 to AC-6, AC-10, AC-15, AC-16, AC-20, AC-21), 6.5; `docs/design-system.md`; existing form components; ADR 0011, 0014.
- **Do:** `src/app/signup/page.tsx` and the client form: six fields, password toggle and hint on the first password field only, per-field errors, nothing sent while client validation fails (shared schema, `zod-jitless` imported first), submit disabled during the request so a repeated activation sends one request, form-level Alert with focus on error and both password fields cleared, other values kept, email-exists error with link to `/login`, network-failure copy distinct from the server copy, link to login, page composes the `auth` module through its public API.
- **Acceptance:** gates pass; sign-up works by hand on the production build; copy comes only from the constants file.
- **Out of scope:** E2E tests (T-27), redirect for signed-in visitors (T-33), dashboard content.
- **Output:** `src/app/signup/*`. Commit scope `feat(app)`.
- **Dependencies:** T-23, T-15.
- **Note added after T-23:** the sign-up action returns `unexpected` (not `serverFailure` text) for every non-duplicate failure, because `defineAction` replaces the message; the screen must show `authCopy.signUp.errors.serverFailure` as the form-level Alert whenever the result is `unexpected`. A duplicate email arrives as a `validation` result with `fieldErrors.email`.

### AUTH-T-25 Tests: sign-up integration A (server validation, limits, stored data)
- **Assignee:** tester
- **Goal:** the server rejects what the client would block, and stores what it should.
- **Requirements:** AUTH-FR-02, 10, 09; AUTH-FL-01-AC-8, AC-11, AC-15, AC-16, AC-17, AC-18 (server half).
- **Read first:** spec 6.1, 10 (rows 3 and 4); the sign-up action; user factory (T-03).
- **Do:** call the action directly (bypassing the client): invalid email, mismatched confirmation, short password, over-limit and whitespace-only values return `validation` with the field and create zero rows (AC-8, 15, 18; at-limit values accepted); hostile names (`<script>alert(1)</script>`, `Robert'); DROP TABLE`) stored verbatim (AC-16, storage half); stored `created_by`, `user_id`, tenant name (AC-17); profile has no email and no email-change path exists in the app (AC-11, spec AUTH-FR-09); counted in Unicode characters for the password too (18 maximum).
- **Acceptance:** `pnpm test` passes (integration project) and cleans up every user; each AC has a named test.
- **Out of scope:** production code (report defects), atomicity and duplicates (T-26).
- **Output:** test files. Commit scope `test(auth)`.
- **Dependencies:** T-23.
- **Note added after T-23:** server failures (fault seam, any non-duplicate Auth error) are asserted as an `unexpected` result with a `ref` and no Auth, database or submitted-value text; the UI copy is asserted in the E2E (T-27).

### AUTH-T-26 Tests: sign-up integration B (atomicity, duplicates, concurrency, direct Auth, no mail)
- **Assignee:** tester
- **Goal:** all-or-nothing sign-up through real GoTrue.
- **Requirements:** AUTH-FR-03, 04, 11; AUTH-FL-01-AC-7, AC-9, AC-10, AC-12, AC-13, AC-14, AC-19, AC-22; AUTH-FL-07-AC-6 (end to end).
- **Read first:** spec 6.1, 6.4, 10 (row 4); ADR 0017 spike outcome; "Test mechanisms (epic 003)" (item a); `tests/db` helpers from T-12.
- **Do:** real GoTrue: duplicate email gives the email-exists error and creates nothing (AC-7); case and whitespace variant (` Ana@X.com `, AC-13); two concurrent sign-ups of the same new email give one user, one tenant, one membership and one email-exists result (AC-14, repeat the race several times); a failure injected in turn at the Auth user, profile, tenant and membership inserts via the architect's mechanism leaves no rows and a second submit succeeds after the fault is removed (AC-12); direct `POST` to the public GoTrue sign-up endpoint with missing, empty, over-length metadata and a 7-character password is rejected with nothing left (AC-19); the mail catcher holds no message after sign-up or login (AC-22); a replayed submit yields one account (AC-10 server half).
- **Acceptance:** tests pass three times in a row (race stable); no temporary constraint or user remains.
- **Out of scope:** production code (report defects), browser tests (T-27).
- **Output:** test files. Commit scope `test(auth)`.
- **Dependencies:** T-23, T-03, T-12.
- **Note added after T-07:** AUTH-FL-01-AC-14 as written says the concurrent loser gets the email-exists error, which GoTrue cannot guarantee (same HTTP 500 as a trigger failure). Assert the architect's reading: exactly one user, tenant and membership exist; the other request gets the email-exists or the generic form-level error; a retry gets email-exists. The spec wording is pending the Product Owner (reported by the orchestrator).
- **Note added after T-25:** `createAuthTestUser().dispose()` (tests/e2e/helpers/auth-users.ts) leaves the user's tenant behind (`tenants.created_by` becomes null on user delete; 60+ stale `Company ...` rows seen locally). Fix it in this task's commit: delete the user's tenant (and memberships through cascade) in `dispose`, and make sure the new tests leave no tenant behind.

### AUTH-T-27 E2E: sign-up
- **Assignee:** tester
- **Goal:** the sign-up screen in a real browser on the production build.
- **Requirements:** AUTH-FR-01, 02, 03, 11; AUTH-FL-01-AC-1 to AC-6, AC-7, AC-9, AC-10, AC-12 (form-level error), AC-13, AC-15, AC-20, AC-21, AUTH-FL-06-AC-6.
- **Read first:** spec 6.1, 6.5, 10; `wireframes.md` `/signup`; E2E rules (section 0); helpers from T-03.
- **Do:** happy path lands on `/dashboard`; every required-field and format error beside its field and nothing sent while invalid (assert no network request); duplicate email shows the field error with the login link and a variant with different case; double-click submits one request (AC-10); sign-up server failure (seam) shows the form-level Alert, focus on it, passwords empty, other values kept (AC-12, AC-6 FL-06); network failure (mechanism e) shows the network copy (AC-20); link to `/login` (AC-21); at-limit values accepted and over-limit rejected in the browser (AC-18 UI half).
- **Acceptance:** `pnpm test:e2e` passes, stable across 3 consecutive runs.
- **Out of scope:** production code (report defects), accessibility and responsive (T-38), dashboard assertions beyond landing (T-35).
- **Output:** spec files. Commit scope `test(e2e)`.
- **Dependencies:** T-24, T-03.

### 6b. Login

### AUTH-T-28 Login action and `/login` screen
- **Assignee:** developer
- **Goal:** login end to end.
- **Requirements:** AUTH-FR-05, 14; AUTH-NFR-02, 03.
- **Read first:** spec 6.2 (AUTH-FR-05, AC-7 to AC-10), 12; `wireframes.md` `/login` (W3, W5); flows FL-02; the sign-up screen and action as the pattern.
- **Do:** `login` Server Action on `defineAction` with the shared schema; email trimmed and lowercased, password not trimmed, only non-empty required; `invalid_credentials` mapped to the single fixed message "Incorrect email or password"; every other failure to the fixed form-level server error, never forwarding Auth or database messages; honors the login fault seam; on success redirect to `/dashboard`. `src/app/login/page.tsx` and client form per wireframes: wrong and unknown email produce identical message, markup and focus target (the password field), password cleared, email kept, network-failure copy, links to sign-up, no description line, one request per activation.
- **Acceptance:** gates pass; login works by hand on the production build.
- **Out of scope:** tests (T-29, T-30), signed-in redirect (T-33), forgot password.
- **Output:** `src/modules/auth/*`, `src/app/login/*`. Commit scope `feat(auth)`.
- **Dependencies:** T-24.

### AUTH-T-29 Tests: login unit and integration
- **Assignee:** tester
- **Goal:** error mapping and server behavior of login.
- **Requirements:** AUTH-FR-05; AUTH-FL-02-AC-1 to AC-8 (logic and server part).
- **Read first:** spec 6.2, 10 (rows 2 and 3); login action; user factory.
- **Do:** unit: `invalid_credentials` and any other Auth error code map to the right copy key and never pass a message through; integration with real GoTrue: valid login sets a session, ` ANA@x.com ` logs in (AC-7), wrong password and unknown email return identical results (AC-8 logic), a password with surrounding spaces is sent unchanged, a login server failure through the seam gives the form-level error, no Auth or database message in the result.
- **Acceptance:** gates pass; each AC named.
- **Out of scope:** production code (report defects), browser (T-30).
- **Output:** test files. Commit scope `test(auth)`.
- **Dependencies:** T-28.

### AUTH-T-30 E2E: login
- **Assignee:** tester
- **Goal:** login in a real browser.
- **Requirements:** AUTH-FR-05; AUTH-FL-02-AC-1 to AC-10; AUTH-NFR-02 (cookie assertions).
- **Read first:** spec 6.2, 7 (AUTH-NFR-02), 10; `wireframes.md` `/login`; the cookie flags found by spike 2 (what E2E may assert about `Secure`).
- **Do:** valid login reaches `/dashboard`; wrong password versus unknown email compared on message, DOM and focus target (AC-8); mixed-case email (AC-7); password cleared and email kept after failure; network failure copy with email kept (AC-9); links to sign-up (AC-10); login server failure via the seam; after login the Auth cookies are `HttpOnly` and `SameSite=Lax` and no session cookie is readable by script.
- **Acceptance:** `pnpm test:e2e` passes, stable across 3 runs.
- **Out of scope:** production code (report defects), accessibility (T-38).
- **Output:** spec files. Commit scope `test(e2e)`.
- **Dependencies:** T-28, T-27.

### 6c. Dashboard and session redirects

### AUTH-T-31 `users` and `tenants` queries, `getActiveTenant`
- **Assignee:** developer
- **Goal:** the data the dashboard needs, with the active company rule in one place.
- **Requirements:** AUTH-FR-12, 06; decision D3.
- **Read first:** ADR 0019, ADR 0003 and 0015 (`withRls`, `fromDbError`); spec 6.3 (AUTH-FR-12, AC-8, AC-9); the data layer; module boundary rules.
- **Do:** `users`: query the caller's own profile; `tenants`: `getActiveTenant(ctx)` returning the earliest membership's tenant (tie-break by membership `id` per the spec wording, or the tie-break the migration provides) and a "no membership" outcome; both run under `withRls` with the verified user and take the `VerifiedContext` as a parameter (no import of `auth`); database failures surface as typed errors; the rule lives only in `getActiveTenant`.
- **Acceptance:** gates pass; scratch calls return the right rows for a signed-up user and a no-membership outcome for a user without one.
- **Out of scope:** the page (T-32), tests (T-34), switcher.
- **Output:** `src/modules/{users,tenants}/*`. Commit scope `feat(tenants)`.
- **Dependencies:** T-20, T-08.

### AUTH-T-32 `/dashboard`: guarded shell, company name, empty state, skeleton, error paths
- **Assignee:** developer
- **Goal:** the empty dashboard, visible only to verified users.
- **Requirements:** AUTH-FR-06, 12, 14; AUTH-NFR-04, 05.
- **Read first:** `wireframes.md` `/dashboard` (shell, top bar, drawer, skeleton, empty state, W1, W3 truncation); spec 6.3 (AC-1 to AC-3, AC-6 to AC-11), 12; `src/components/layout/`; `src/app/error.tsx` and the status page; flows FL-03.
- **Do:** `src/app/dashboard/layout.tsx` and `page.tsx` that each verify the session themselves with `getUser()` (the proxy is not the boundary): no session redirects to `/login` before any content renders; Auth unreachable shows the platform error page (not a redirect); the active company name in the top bar (truncated, full name available), `h1` "Dashboard", empty-state block, "Log out" control in place (action in T-36), mobile drawer with focus trap and Esc returning focus to the hamburger; `loading.tsx` skeleton; no membership or no profile logs one event without secrets and shows the platform error page; a failing database read shows the platform error page with no partial content. Page composes `auth`, `users` and `tenants` through their public APIs.
- **Acceptance:** gates pass; dashboard works by hand on the production build; copy only from the constants file.
- **Out of scope:** sign-out behavior (T-36), redirects of signed-in visitors on `/login` and `/signup` (T-33), tests (T-34, T-35), any dashboard content beyond the empty state.
- **Output:** `src/app/dashboard/*`, layout components. Commit scope `feat(app)`.
- **Dependencies:** T-28, T-31.

### AUTH-T-33 Redirects for signed-in visitors on `/login` and `/signup`, outage rendering
- **Assignee:** developer
- **Goal:** session redirects and graceful outage behavior on the two public screens.
- **Requirements:** AUTH-FR-08; AUTH-FL-05-AC-1 to AC-5.
- **Read first:** spec 6.3 (AUTH-FR-08, FL-05 ACs), 12 (Auth outage row); flows FL-05; the pages from T-24 and T-28.
- **Do:** `/login` and `/signup` redirect a verified user to `/dashboard` and ignore every query string (no `next` handling, no external redirect); when the session cannot be verified because Auth is unreachable the page renders the form (visitor treated as signed out) and the form-level error appears on submit.
- **Acceptance:** gates pass; `/login?next=https://evil.example` lands on `/dashboard` when signed in.
- **Out of scope:** tests (T-35), a `next` parameter feature.
- **Output:** edits to the two pages. Commit scope `feat(app)`.
- **Dependencies:** T-32.
- **Note added after T-19:** `getClaims()` in `src/proxy.ts` is not wrapped in a try/catch. Wrap it so an Auth outage never makes the proxy throw (the request continues with the CSP and no cookie change), so `/login` and `/signup` can render their outage state.
- **Note added after T-22:** in the same commit add the test in `src/proxy.session.test.ts`: `getClaims` mocked with `mockRejectedValue(new TypeError("fetch failed"))`, expect status 200, the CSP present and no `set-cookie`. T-34 and T-35 also cover the layout-level form of mechanism (b) (no session or tampered cookie gives a redirect to `/login` and no content), which could not be tested before the dashboard layout exists.
- **Note added after T-32:** the approved wireframe says the dashboard skeleton (`src/app/dashboard/loading.tsx`) appears only after about 300 ms; T-32 left it immediate because no component had a delay. Add the delay in this task's commit (CSS-only delayed reveal, no layout shift, no client JS if possible) so it matches the wireframe.

### AUTH-T-34 Tests: dashboard unit and integration
- **Assignee:** tester
- **Goal:** the logic criteria of the dashboard.
- **Requirements:** AUTH-FR-06, 12; AUTH-FL-03-AC-5, AC-7, AC-8, AC-9, AC-11.
- **Read first:** spec 6.3, 10 (rows 2, 5, 6); "Test mechanisms (epic 003)" (b, c, d); T-31 and T-32 code.
- **Do:** unit: `getActiveTenant` earliest-membership rule with equal-timestamp tie-break by `id` (AC-9); integration: server functions called with no proxy and an invalid cookie return no content (AC-7); tampered or expired cookie gives a redirect outcome and no 500 (AC-5); a verified user without membership and one without profile give the error outcome and exactly one captured log entry with no secrets (AC-8, mechanism c); an injected database failure gives the error outcome with no partial content (AC-11).
- **Acceptance:** gates pass; each AC named.
- **Out of scope:** production code (report defects), browser (T-35).
- **Output:** test files. Commit scope `test(app)`.
- **Dependencies:** T-32.

### AUTH-T-35 E2E: dashboard, session handling, redirects
- **Assignee:** tester
- **Goal:** dashboard access and session redirects in a real browser.
- **Requirements:** AUTH-FR-06, 08, 12; AUTH-FL-03-AC-1 to AC-8, AC-10, AC-11; AUTH-FL-05-AC-1 to AC-5; AUTH-FL-01-AC-16 (escaped render).
- **Read first:** spec 6.1 (AC-16), 6.3, 10 (row 8); `wireframes.md` `/dashboard`; storage-state helper (T-03).
- **Do:** signed-out `/dashboard` redirects to `/login` and no dashboard markup is ever served (assert the response, not only the final URL); signed-in dashboard shows the shell, company name, `h1` "Dashboard", empty state; a user with a hostile first name or company shows it escaped in the top bar (AC-16 render half); slow load shows the skeleton with no flash of content or sign-in form (AC-10, throttle or delayed seam); expired and tampered cookies redirect with no 500 (AC-5); Auth outage on `/dashboard` shows the platform error page and on `/login` renders the form with the error on submit (AC-6, FL-05-AC-5, mechanism d); no membership or no profile shows the error page (AC-8); signed-in visitors on `/login` and `/signup` land on `/dashboard`, including with `?next=https://evil.example` (FL-05-AC-1 to AC-4); two-tab behavior is covered in T-37.
- **Acceptance:** `pnpm test:e2e` passes, stable across 3 runs; dashboard tests reuse storage state.
- **Out of scope:** production code (report defects), sign-out tests (T-37).
- **Output:** spec files. Commit scope `test(e2e)`.
- **Dependencies:** T-33, T-30.

### 6d. Sign-out

### AUTH-T-36 Sign-out action and "Log out" control
- **Assignee:** developer
- **Goal:** sign-out of this session only.
- **Requirements:** AUTH-FR-07; decision D8.
- **Read first:** spec 6.3 (AUTH-FR-07, AUTH-FL-04-AC-1 to AC-7), 12 (sign-out failure row); `wireframes.md` (toast, Q4, Q5, Q9); ADR 0018 with spike outcome (cookie removal); flows FL-04.
- **Do:** `signOut` Server Action on `defineAuthedAction` using local scope; removes the Auth cookies and lands on `/login`; a failure keeps the user on the dashboard with the error toast and a retry ("Log out" stays the retry); honors the sign-out fault seam; the control disables or ignores a second activation so a double-click sends one request.
- **Acceptance:** gates pass; sign-out works by hand and a second browser session stays signed in.
- **Out of scope:** global sign-out, tests (T-37).
- **Output:** `src/modules/auth/*`, dashboard control edit. Commit scope `feat(auth)`.
- **Dependencies:** T-32.

### AUTH-T-37 Tests: sign-out (integration and E2E)
- **Assignee:** tester
- **Goal:** sign-out criteria, including local scope and Back.
- **Requirements:** AUTH-FR-07; AUTH-FL-04-AC-1 to AC-7; AUTH-FL-03-AC-4.
- **Read first:** spec 6.3, 10 (rows 5 and 8); flows FL-04 ACs; "Test mechanisms (epic 003)".
- **Do:** integration: after sign-out the old refresh token no longer yields a session on this device while a second session of the same user (separate sign-in) still works (AC-7 local scope). E2E: sign-out lands on `/login` with the Auth cookies removed (AC-1, AC-6); browser Back after sign-out does not show the dashboard; two tabs: sign out in tab 1, reload tab 2 redirects to `/login` (FL-03-AC-4); two browser contexts: sign out in one, the other stays signed in (AC-7); double-click sends exactly one sign-out request and lands on `/login` (AC-5); failed sign-out (seam) keeps the user on the dashboard with the error toast and a working retry.
- **Acceptance:** `pnpm test` and `pnpm test:e2e` pass; E2E stable across 3 runs.
- **Out of scope:** production code (report defects).
- **Output:** test files. Commit scope `test(e2e)`.
- **Dependencies:** T-36, T-35.

---

## 7. Cross-cutting

### AUTH-T-38 Cross-cutting: accessibility, keyboard, responsive, drawer, focus
- **Assignee:** tester
- **Goal:** AUTH-FL-06 criteria on the three screens.
- **Requirements:** AUTH-NFR-04, 05; AUTH-FR-14; AUTH-FL-06-AC-1 to AC-7 (AC-7 in T-40).
- **Read first:** spec 6.5, 7, 10 (rows 7 and 8); flows section 6 (cross-cutting AC-1 to AC-3); `tests/e2e/helpers/axe.ts`; the epic 002 accessibility tests as a pattern.
- **Do:** axe clean on `/signup`, `/login`, `/dashboard` in light and dark, including error and loading states where reachable (AC-1); keyboard order matches the wireframes and every control is reachable (AC-2); no horizontal scroll at 320, 375 and 1280, usable at 375 and 1280 (AC-3); with a 100-character company name and a 100-character first name at 320 and 375 there is no horizontal scroll and "Log out" remains visible (AC-4); the mobile drawer closes on Esc and focus returns to the hamburger (AC-5); after a form-level sign-up error focus is on the Alert and both password fields are empty (AC-6, if not already asserted in T-27).
- **Acceptance:** `pnpm test:e2e` passes, stable across 3 runs.
- **Out of scope:** production code (report defects), designer judgment (T-45).
- **Output:** spec files. Commit scope `test(e2e)`.
- **Dependencies:** T-37.

### AUTH-T-39 Cross-cutting: CSP fixture on the new forms, cookie flags, no browser client in the bundle
- **Assignee:** tester
- **Goal:** platform guarantees hold on the new screens.
- **Requirements:** AUTH-NFR-02, 03; AUTH-NFR-06.
- **Read first:** spec 7 (AUTH-NFR-02, 03), 10 (last row); ADR 0018 spike outcome; `tests/e2e/helpers/` CSP fixture (PH-AC-78); `.next` build output.
- **Do:** confirm that every E2E test of T-27, T-30, T-35, T-37 and T-38 ran under the CSP-violation fixture and add one dedicated test per screen that fails on a violation after submitting each form (catches a client file missing the `zod-jitless` first import); cookie assertions after sign-up, login, refresh and sign-out: `HttpOnly`, `SameSite=Lax`, `Secure` as far as the spike says is observable, removal on sign-out, no session cookie readable from `document.cookie`; a build-output check that no browser Supabase client (for example `createBrowserClient`) appears in the client bundle.
- **Acceptance:** `pnpm test` and `pnpm test:e2e` pass; reintroducing a missing jitless import in a scratch copy fails the fixture test (mutation, not committed).
- **Out of scope:** production code (report defects), changing the CSP.
- **Output:** test files. Commit scope `test(e2e)`.
- **Dependencies:** T-37.

### AUTH-T-40 Cross-cutting: no password in logs, no forwarded Auth or database messages
- **Assignee:** tester
- **Goal:** secrets and internals never leave the server.
- **Requirements:** AUTH-NFR-02; AUTH-FR-05; AUTH-FL-06-AC-7; spec 9 (messages never forwarded).
- **Read first:** spec 6.5 (AUTH-FL-06-AC-7), 9, 10 (row 7); "Test mechanisms (epic 003)" (item c); the epic 002 leakage tests (PH-AC-11) as a pattern.
- **Do:** with a unique sentinel password, run sign-up and login (success, wrong password, duplicate email, injected server failure) and assert the sentinel appears in no captured server log line, in no response body or RSC payload, in no `Result` and in no header; forced Auth and database failures return only the fixed copy (no GoTrue or SQL message text).
- **Acceptance:** `pnpm test` and `pnpm test:e2e` pass; stable across 3 runs; a temporary log of the password in a scratch copy fails the test (mutation, not committed).
- **Out of scope:** production code (report defects).
- **Output:** test files. Commit scope `test(e2e)`.
- **Dependencies:** T-37.

### AUTH-T-41 README steps and pre-deploy checklist
- **Assignee:** developer
- **Goal:** a new developer can start Supabase, reset the database, sign up and reach the dashboard; the cloud settings are written down.
- **Requirements:** spec 13 (definition of done); AUTH-NFR-08 (cloud half deferred).
- **Read first:** `README.md`, spec 13, 7 (AUTH-NFR-08), `docs/architecture.md` (pre-deploy checklist if any), `package.json` scripts, `.env.example`.
- **Do:** README: numbered steps (start local Supabase with Auth, `pnpm db:reset`, `pnpm dev`, sign up, land on the dashboard, sign out), the second Playwright project and its prerequisites, the mail catcher address if documented, and a short pre-deploy checklist item: every cloud Supabase project must set `minimum_password_length = 8` and `enable_confirmations = false` (and the cookie and redirect settings the spikes found). No other documentation.
- **Acceptance:** the steps work on a clean clone (follow them once and record the result in the reply); lint and format checks pass.
- **Out of scope:** deployment, cloud setup.
- **Output:** `README.md`, `docs/architecture.md` checklist line. Commit scope `docs(readme)`.
- **Dependencies:** T-37.

---

## 8. Verification and acceptance

### AUTH-T-42 Architect final check and ADR confirmation
- **Assignee:** architect
- **Goal:** the code matches ADRs 0017 to 0019 and `docs/architecture.md`; extensibility holds.
- **Requirements:** AUTH-NFR-01, 02, 06, 07; AUTH-FR-13.
- **Read first:** ADR 0017 to 0019 with spike outcomes; all epic code and tests; `docs/architecture.md`; the T-13 reply.
- **Do:** review module boundaries (no module imports another; pages compose), `getActiveTenant` as the only place of the active-company rule, no browser client, cookie handling, no message forwarding, the trigger's extensibility for invitations and the effect of adding `role`; confirm or amend the ADRs and `docs/architecture.md`; findings in the reply; defects return as fix tasks added by the orchestrator.
- **Acceptance:** ADRs consistent with the code; no unresolved must-fix.
- **Out of scope:** code changes, new product scope.
- **Output:** edited ADRs and `docs/architecture.md`. Commit scope `docs(adr)`.
- **Dependencies:** T-38, T-39, T-40, T-41.

### AUTH-T-43 Full gates, CI parity and criterion coverage map
- **Assignee:** tester
- **Goal:** everything passes as in CI, and every criterion maps to a test or a named check.
- **Requirements:** AUTH-NFR-06; all AC.
- **Read first:** spec 6, 7, 10, 13; `.github/workflows/ci.yml`; the epic 002 `acceptance/ac-coverage.md` as the pattern; all test files of this epic.
- **Do:** run the CI commands in order on a clean database (`pnpm lint`, `typecheck`, `format:check`, `test`, `build`, `db:reset`, `db:schema` with an empty `git diff src/db`, `test:db`, `test:e2e`, the generator smoke step) with the CI stack (including `gotrue`); write `specs/003-auth-memberships/ac-coverage.md`: one row per AC and NFR (test file and name, or a named manual check such as the designer comparison), flagging every gap; list flaky tests found across two E2E runs (one at a time).
- **Acceptance:** all commands pass; the map has no uncovered AC (gaps become fix tasks added by the orchestrator).
- **Out of scope:** production code changes (report defects).
- **Output:** `ac-coverage.md`. Commit scope `docs(specs)`.
- **Dependencies:** T-42.

### AUTH-T-44 Focused security verification of RLS and authentication (fresh tester)
- **Assignee:** tester (a new instance that wrote none of the epic's tests)
- **Goal:** an independent attempt to break tenant isolation and authentication.
- **Requirements:** AUTH-NFR-01, 02; AUTH-FR-05, 06, 13; `specs/README.md` "Verification".
- **Read first:** `specs/README.md` "Verification" (format), spec 8, 9, 12, 14; ADR 0017 to 0019; the migrations and auth code. Do not read the epic's tests first; form attack cases from the spec.
- **Do:** try, against the real local stack with throwaway users: cross-tenant reads and writes through every table and the `authenticated` and `anon` roles (including via the disabled Data API and `handle_new_user` execution), self-join and tenant insert, forged or tampered cookies, a replayed refresh token after sign-out, bypassing the proxy, `?next=` open redirect, direct GoTrue calls (sign-up with bad metadata, user update endpoint: record the known gap of AUTH-FR-09), enumeration differences between wrong password and unknown email, error message leakage. Write findings (reproduction, severity) without fixing.
- **Acceptance:** `specs/003-auth-memberships/security-verification.md` lists each attempt with the result; any exploitable finding becomes a fix task added by the orchestrator before T-46.
- **Out of scope:** fixing defects, rate limiting (known gap), new scope.
- **Output:** `security-verification.md`. Commit scope `docs(specs)`.
- **Dependencies:** T-43.

### AUTH-T-45 Designer comparison with the approved wireframes and design system
- **Assignee:** ui-ux-designer
- **Goal:** the implemented screens match wireframes v1 and the design system (AUTH-FR-14).
- **Requirements:** AUTH-FR-14; AUTH-NFR-04, 05.
- **Read first:** `wireframes.md` (approved v1, section 6 decisions W1 to W5), `docs/design-system.md`, spec 6.5, the implemented screens run on a production build (light, dark, 320, 375, 1280).
- **Do:** compare layout, states, microcopy, focus order, tokens and components for `/signup`, `/login`, `/dashboard` (including drawer, skeleton, toast, empty state, D4 copy); list deviations as match / acceptable / must fix; no redesign.
- **Acceptance:** `specs/003-auth-memberships/designer-comparison.md` with one row per screen and state; must-fix items become fix tasks added by the orchestrator before T-46.
- **Out of scope:** code changes, Figma, new wireframes.
- **Output:** `designer-comparison.md`. Commit scope `docs(design)`.
- **Dependencies:** T-43 (Independent of T-44).

### AUTH-T-46 Final acceptance
- **Assignee:** product-manager
- **Goal:** accept the epic against the spec with evidence.
- **Requirements:** every AUTH-FR and AUTH-NFR; spec 13.
- **Read first:** spec 6, 7, 13, 14; `ac-coverage.md`, `security-verification.md`, `designer-comparison.md`, `backlog.md`, the architect replies; `specs/README.md`.
- **Do:** re-run the key commands myself (lint, typecheck, `test`, `test:db`, `test:e2e`, build); write `specs/003-auth-memberships/acceptance.md`: a checklist over every requirement ID (met / partially / not met / deferred) with evidence, marking evidence taken only from another agent's notes; confirm nothing outside spec section 3 was added (`git diff --stat da766119f21510d9b67bfc5d039cd777337e8b99..HEAD`); `backlog.md` holds the rate-limiting gap, the GoTrue user-update gap (AUTH-FR-09) and non-blocking findings; update the epic status in `specs/README.md`; a short retrospective note if useful.
- **Acceptance:** every requirement met or deferred with the orchestrator's agreement; the cloud half of AUTH-NFR-08 listed as deferred to the pre-deploy checklist.
- **Out of scope:** fixing defects.
- **Output:** `acceptance.md`, `specs/README.md`, `backlog.md`. Commit scope `docs(specs)`.
- **Dependencies:** T-44, T-45.

### AUTH-T-47 Fix: sign-up password maximum of 18 characters
- **Assignee:** developer
- **Goal:** the Product Owner decided (2026-11-13) that the sign-up password maximum is **18 characters** (code points), replacing the 72-byte rule of D4. 18 code points are at most 72 UTF-8 bytes (4 bytes each), so the GoTrue/bcrypt limit can never be exceeded, whatever the characters. The minimum stays 8 characters; passwords are still never trimmed; login keeps no maximum.
- **Requirements:** AUTH-FR-02, AUTH-FL-01-AC-18, decision D4.
- **Read first:** `src/modules/auth/schemas/fields.ts`, `src/modules/auth/copy.ts` (`signUp.errors.passwordTooLong`), `src/modules/auth/schemas/schemas.test.ts`, spec lines naming 72/73 bytes (D4, AUTH-FR-02, AUTH-FL-01-AC-18, section 10 test row, open point 2), ADR 0017 (item 5 and consequences) and `docs/architecture.md` "Input limits (D4)".
- **Do:** replace the byte rule in `fields.ts` by a maximum of 18 Unicode code points (remove the `TextEncoder` byte counting); change the message to "Use 18 characters or fewer." (in the style of the other limits, never mention bytes); update the T-17 test cases (boundaries 7/8 and 18/19 characters, including a multi-byte case such as 18 and 19 emoji; spaces kept unchanged and counted; login unchanged); update spec (D4, AUTH-FR-02, AC-18, section 10 row), `docs/architecture.md` and ADR 0017 (short amendment: byte limit kept as the reason, 18 characters is the product limit) to say 18 characters; update the wording in the not-yet-run tasks of this file (T-16, T-17 text, and any other task or acceptance text that says 72 bytes, 73 bytes or 25 emoji) to 18/19 characters; grep `specs/`, `docs/` and `src/` for leftovers.
- **Acceptance:** gates pass; grep finds no stale "72 bytes" rule except in the historical spike outcome and amendment text, which stays as evidence.
- **Out of scope:** any change to the minimum, trimming, login, the database or the trigger.
- **Output:** the files above. Commit scope `fix(auth)`.
- **Dependencies:** T-17.

### AUTH-T-48 Fix: flaky `set-updated-at` test
- **Assignee:** tester
- **Goal:** `tests/db/set-updated-at.test.ts` (PH-AC-69, "a client-supplied updated_at is overwritten") fails intermittently (several runs in a row during T-18) and blocks the `test:db` gate that every task needs.
- **Read first:** `tests/db/set-updated-at.test.ts`, the `set_updated_at` trigger migration, `specs/003-auth-memberships/backlog.md` ("Flaky test found during AUTH-T-11"), `tests/utils/`.
- **Do:** find the real cause (suspected: the test compares `updated_at` at millisecond resolution, so two writes in the same millisecond tie, or a clock tie inside one transaction) and fix the test so it is deterministic (for example wait for a clock tick between writes, or compare with the database clock at microsecond precision) without weakening what PH-AC-69 proves. If the cause is in the trigger, report it instead of hiding it.
- **Acceptance:** the file passes 20 times in a row (`pnpm exec vitest run --project db tests/db/set-updated-at.test.ts` or the repo's equivalent), `pnpm test:db` passes 3 times in a row, gates pass; the backlog entry is marked fixed.
- **Out of scope:** any other test or production code.
- **Output:** the test file, `backlog.md`. Commit scope `test(db)`.
- **Dependencies:** T-47.

### AUTH-T-49 Fix: flaky profiles lock in E2E
- **Assignee:** tester
- **Goal:** `holdProfilesLock()` (ACCESS EXCLUSIVE lock on `public.profiles`, used to keep the dashboard slow so the skeleton shows) stalled other workers' dashboard loads and made the `auth` project fail about 1 run in 5 with 13 to 21 s timeouts (AUTH-FL-05-AC-2 to AC-4, sometimes `auth-login.spec.ts`).
- **Requirements:** AUTH-FL-03-AC-10, AUTH-NFR-04, AUTH-FL-06-AC-2 (unchanged, same assertions).
- **Do:** move the two lock-holding tests to `tests/e2e/auth-slow-dashboard.spec.ts` (serial, one worker) and run it in a new `auth-slow` Playwright project that depends on `auth` and is excluded from it, so no other test runs while the lock is held. A row lock does not block plain reads and a delay seam would need production code, so this is the simplest robust option. No production code changed.
- **Acceptance:** lint, typecheck, `test` pass; `test:e2e` passes 5 runs in a row with no failures.
- **Out of scope:** production code.
- **Output:** the spec file, `playwright.config.ts`, the two source specs, this file. Commit scope `test(e2e)`.
- **Dependencies:** T-48.

### AUTH-T-50 Fix: close coverage gaps G1 and G2
- **Assignee:** tester
- **Goal:** AUTH-T-43 (`ac-coverage.md`) found two partial criteria: AUTH-FL-05-AC-5 (nothing ran `redirectSignedInVisitor` or the pages with Auth down, G1) and the sign-up half of AUTH-FL-03-AC-6 (no transport-level Auth failure test for the sign-up action, G2).
- **Requirements:** AUTH-FR-08, AUTH-FL-05-AC-5, AUTH-FL-03-AC-6.
- **Do:** add `tests/db/redirect-signed-in-visitor.test.ts` (with `stubAuthOutage`: `redirectSignedInVisitor`, the login page and the signup page render without redirect or throw, with and without a cookie; positive control: a valid session redirects to `/dashboard`); add one sign-up test with `stubAuthOutage` to `tests/db/sign-up-atomicity.test.ts` (generic unexpected result with a ref, no rows, no session cookie); update `ac-coverage.md`; record the G4 mislabelled AC numbers in `backlog.md` (no relabelling).
- **Acceptance:** lint, typecheck, format:check, `test`, `test:db` and `test:e2e` pass.
- **Out of scope:** production code; relabelling tests.
- **Output:** the two test files, `ac-coverage.md`, `backlog.md`, this file. Commit scope `test(db)`.
- **Dependencies:** T-43.

---

## 9. What each task must cover (from `traceability.md` section 5)

| Item that must have an explicit task or test | Task(s) |
|----------------------------------------------|---------|
| Three spikes (spec 11, slices 1 to 3), outcomes in ADR 0017, 0018 and `backlog.md` | T-04, T-05, T-06; reviewed in T-07 |
| Spike 1 includes the concurrent-duplicate error, email case and the 72-byte password limit | T-04; consumed by T-16, T-23, T-26 |
| CSP-violation fixture run against the new forms (AUTH-NFR-03) | T-03 (project uses the fixture), T-39, every E2E task |
| Per-test user factory with admin-API cleanup, no shared demo user | T-03 |
| Failure-injection seams for sign-up, login, sign-out (and outage, database read) | T-21 (build), T-22 (unit), T-27, T-29, T-35, T-37 (use) |
| AUTH-FL-06-AC-5 (drawer focus and Esc) | T-32 (build), T-38 (test) |
| `backlog.md` entry for rate limiting (D6) | T-06 (findings), T-46 (final check) |
| End-of-epic designer comparison (AUTH-FR-14) | T-45, T-46 |
| Focused security verification of RLS and authentication | T-44 |
| D4 error copy precondition of the sign-up task | T-15 (before T-23, T-24) |
| Mechanisms named by the architect (per-step atomicity, session boundary, logged event, outage, network, module imports) | T-07, used by T-12, T-21, T-22, T-26, T-34, T-40 |
| `gotrue` in CI, `minimum_password_length = 8`, `enable_confirmations = false` asserted | T-01, T-02, T-41 (cloud checklist) |

## 10. Traceability: requirement to tasks to tests

| Requirement | Build tasks | Tests and verification |
|-------------|-------------|------------------------|
| AUTH-FR-01 | T-14, T-24 | T-27, T-45 |
| AUTH-FR-02 | T-09, T-15, T-16, T-23, T-24 | T-12, T-17, T-25, T-26, T-27 |
| AUTH-FR-03 | T-23, T-24 | T-26, T-27 |
| AUTH-FR-04 | T-04, T-09, T-23 | T-12, T-26 |
| AUTH-FR-05 | T-16, T-28 | T-29, T-30, T-40, T-44 |
| AUTH-FR-06 | T-19, T-20, T-32 | T-22, T-34, T-35, T-44 |
| AUTH-FR-07 | T-36 | T-37 |
| AUTH-FR-08 | T-33 | T-35 |
| AUTH-FR-09 | T-08, T-23 (no email change path), T-06 (backlog) | T-12, T-25, T-44 (known gap recorded), T-46 |
| AUTH-FR-10 | T-08, T-09, T-23 | T-12, T-25 |
| AUTH-FR-11 | T-23, T-24, T-36 | T-26, T-27, T-37 |
| AUTH-FR-12 | T-31, T-32 | T-34, T-35 |
| AUTH-FR-13 | T-08, T-10 | T-10, T-11, T-13, T-44 |
| AUTH-FR-14 | T-14, T-15, T-24, T-28, T-32 | T-38, T-45 |
| AUTH-NFR-01 | T-08 | T-11, T-44 |
| AUTH-NFR-02 | T-05, T-18, T-19 | T-22, T-30, T-39, T-40, T-44 |
| AUTH-NFR-03 | T-16, T-24, T-28 | T-17, T-39 |
| AUTH-NFR-04 | T-24, T-28, T-32 | T-38, T-45 |
| AUTH-NFR-05 | T-24, T-28, T-32 | T-38, T-45 |
| AUTH-NFR-06 | all build tasks | T-43 |
| AUTH-NFR-07 | T-09 | T-13, T-42 |
| AUTH-NFR-08 | T-01 | T-02, T-41 (cloud half deferred), T-46 |

Criterion coverage: every AC of spec section 6 maps to a test or named check in `ac-coverage.md` (T-43). Levels follow spec 10: unit T-17, T-22, T-29, T-34; `tests/db` T-10, T-11, T-12; integration against real Supabase and GoTrue T-22, T-25, T-26, T-29, T-34, T-37; E2E T-27, T-30, T-35, T-37 to T-40; manual or review T-13, T-42, T-44, T-45, T-46.

## 11. Critical path and parallelism

- **Critical path (sequential):** T-01 -> T-04 -> T-07 -> T-08 -> T-09 -> T-12 -> T-13 -> T-20 -> T-21 -> T-23 -> T-24 -> T-27 -> T-28 -> T-30 -> T-32 -> T-33 -> T-35 -> T-36 -> T-37 -> T-38 -> T-42 -> T-43 -> T-44 -> T-46. Side branches that rejoin: T-14 -> T-15 -> T-16 (before T-23); T-05 -> T-18 -> T-19 (before T-22); T-03 (before T-26, T-27).
- **Independent (may run in parallel, default is still sequential):** T-05 and T-06 with T-04; T-02 with T-03; T-10 with T-11; T-14 and T-15 with T-08 to T-13; T-38, T-39, T-40, T-41 with each other; T-44 with T-45. Do not run in parallel two tasks that edit the same file: T-24, T-28 and T-33 edit the pages; T-23, T-28 and T-36 edit the `auth` module; `playwright.config.ts` is edited by T-03 only (later tasks add spec files, not config); never run two E2E runs at once.
- **Verification rhythm:** developer builds -> tester verifies (fresh agent) -> architect check at the data layer and at the end -> designer comparison -> fresh security verification -> product-manager accepts once at the end.
- **Gate for starting:** the traceability check on spec + tasks has no open finding, and the Product Owner has approved this list.

## 12. Change log

| Date | Change |
|------|--------|
| 2026-11-13 | First draft written from the approved spec (sections 6 to 13 and 17) and `traceability.md` section 5. Status Draft; not executable until the traceability check passes and the Product Owner approves. 46 tasks. |
