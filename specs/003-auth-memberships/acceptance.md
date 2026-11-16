# 003 Auth and memberships: acceptance (AUTH-T-46)

Date: 2026-11-16. Acceptor: `product-manager` (no shell in this session). Spec: [spec.md](spec.md) (Approved 2026-11-13). Tree: `main`, HEAD `014995f`.

**Verdict: accepted pending Product Owner sign-off.** Every requirement is met, with two honest qualifiers (the cloud half of AUTH-NFR-08 is deferred; AUTH-FR-09 carries a known, recorded GoTrue gap) and a short list of residual caveats and open items for the Product Owner below. Nothing is "not met".

## How to read the evidence

| Tag | Meaning |
|-----|---------|
| **[O]** | Re-run by the orchestrator, evidence from the orchestrator's session (not re-run by me; I have no shell). |
| **[R]** | Verified by me by reading files in this session (spec, `ac-coverage.md`, `security-verification.md`, `designer-comparison.md`, ADRs, README, `docs/architecture.md`, `backlog.md`). I did not open the test sources; I rely on the coverage map for test names. |
| **[A]** | Taken only from another agent's notes (tester, security tester, designer, architect); not independently re-verified. |

## Gates

| Command (on `main`, HEAD `014995f`) | Result | Evidence |
|-------------------------------------|--------|----------|
| `pnpm lint` | OK, exit 0 | [O] |
| `pnpm typecheck` | OK, exit 0 | [O] |
| `pnpm test` | 803 passed, exit 0 | [O]; same count in `ac-coverage.md` [A] |
| `pnpm build` | OK, exit 0 | [O] |
| `pnpm test:db` | 578 passed, 18 files, exit 0 | [O]; `ac-coverage.md` records 568 before AUTH-T-50 added the G1 and G2 tests (+10), consistent [R] |
| `pnpm test:e2e` | 317 passed in 1.2 min (projects `chromium`, `auth`, `auth-slow`), exit 0 | [O]; two earlier runs of 317 with zero flaky in `ac-coverage.md` [A] |
| `pnpm format:check`, `db:reset`, `db:schema` empty diff, generator smoke | OK | [A] `ac-coverage.md` (AUTH-T-43); not re-run now |
| Real CI run after push, `pnpm audit`, gitleaks | Not run | Not verified; the orchestrator pushes and checks CI |

**Scope check (`git diff --stat da766119f21510d9b67bfc5d039cd777337e8b99..HEAD`):** run by the orchestrator: 101 files changed. Outside `specs/` and `tests/`, every path belongs to spec section 3 "In scope": the three screens and their `_lib`, modules `auth`/`users`/`tenants`, `src/lib/supabase/`, `src/proxy.ts`, fault-injection and env changes, `src/db/schema` (generated), `playwright.config.ts`, `eslint.config.mjs`, `scripts/db-schema.mts`, `supabase/config.toml`, ADRs and `docs/architecture.md`. The only migrations are the two new files (`profiles_tenants_memberships`, `handle_new_user_trigger`); no existing migration or table was altered. The orchestrator read file names, not every diff [O].

## Functional requirements

| ID | Verdict | Evidence |
|----|---------|----------|
| AUTH-FR-01 Sign-up form | Met | All ACs (FL-01-AC-1, 2, 15, 16, 21, 22) mapped to db and E2E tests in `ac-coverage.md` [R]; E2E and db green [O]; designer comparison: layout, order, copy match (D-1 noted) [A] |
| AUTH-FR-02 Validation and limits (password 8 to 18 characters) | Met | AC-2 to AC-6, 8, 15, 16, 18, 19: unit, db and E2E [R]; boundaries 7/8 and 18/19 including emoji [A]; fix AUTH-T-47 done (18-character rule) [R, tasks table]; direct GoTrue rejection of bad input confirmed independently (3.1 to 3.7) [A] |
| AUTH-FR-03 Duplicate email | Met | AC-7, 13, 14 covered at db and E2E [R]; direct GoTrue duplicate returns `user_already_exists`, exact and upper case (3.10) [A]. Q1 oracle accepted by the Product Owner |
| AUTH-FR-04 Atomic user, profile, tenant, membership | Met | AC-9, 12, 14, 17, 19 and FL-07-AC-6: failure at each of the four steps leaves nothing, retry succeeds; direct GoTrue calls leave no orphan (3.1 to 3.6, 3.12) [R][A]; ADR 0017 confirmed by the architect (T-42) [R] |
| AUTH-FR-05 Login | Met | AC-1 to AC-10 covered [R]; wrong password and unknown email identical in message, body and focus (6.1, 6.3) [A]. Residual: login timing differs (F1), accepted with Q1 |
| AUTH-FR-06 Dashboard guarded, shell, empty state | Met | FL-03-AC-1 to AC-7, AC-10, AC-11 covered [R]; signed-out `/dashboard` redirects with no dashboard content, tampered, `alg: none` and prefetch/`x-middleware-subrequest` variants denied (4.2 to 4.13) [A]. Skeleton judged only by test (see G-2) |
| AUTH-FR-07 Sign-out, local scope | Met | FL-04-AC-1 to AC-7 covered [R]; replay of old cookies and refresh token denied after sign-out, other device stays signed in (5.1 to 5.5) [A] |
| AUTH-FR-08 Signed-in redirects, outage rendering | Met | FL-05-AC-1 to AC-5 covered; AC-5 closed by AUTH-T-50 (`tests/db/redirect-signed-in-visitor.test.ts`) [R]; no external redirect via `next` and variants (4.15, 4.16) [A] |
| AUTH-FR-09 Email not changeable through the app | Met, with a known gap | App has no screen, field or endpoint; static test "AUTH-FR-09" plus FL-01-AC-11 [R]. GoTrue's own `PUT /auth/v1/user` stays open to the signed-in user (F2, confirmed by the security pass [A]); recorded in `backlog.md` [R]; the requirement text itself names this gap. Needs Product Owner acceptance (open item 2) |
| AUTH-FR-10 Names on profile, no email | Met | FL-01-AC-1, 11, 17: profile stores names, has no email column [R] |
| AUTH-FR-11 Double submit, one account | Met | AC-10, AC-14: double click sends one request; repeated concurrent rounds give one user, one tenant, one membership [R]; 8 concurrent direct sign-ups gave exactly 1 user (3.11) [A]. See F3 note |
| AUTH-FR-12 Active company via `getActiveTenant` only; no membership or profile gives the error page | Met | FL-03-AC-8, AC-9 covered at unit, db and E2E [R]; architect confirmed `getActiveTenant` as the only place of the rule (ADR 0019 confirmation, T-42) [R] |
| AUTH-FR-13 RLS matrix and `is_tenant_member` | Met | FL-07-AC-1 to AC-7 covered in `tests/db` [R] [O]; independent attack run: every cell of the matrix DENIED or restricted as specified (1.1 to 1.25), three SELECT-only policies, no write policy, fail-closed runtime role [A] |
| AUTH-FR-14 Screens match approved wireframes v1 | Met, with caveats | Designer comparison (T-45): no must-fix; copy verbatim from the wireframes and `copy.ts` [A]. Wireframe copy asserted from one constants file in tests [R]. Caveats: D-1 to D-3 (below), G-1 to G-4 and uncaptured submitting states (below). Per spec 6.5 this verification is the designer comparison |

## Non-functional requirements

| ID | Verdict | Evidence |
|----|---------|----------|
| AUTH-NFR-01 RLS, write-closed, isolation in the database | Met | AUTH-FL-07-AC-1 to AC-5 pass in `tests/db` [O][R]; schema guard (every table has RLS and a policy) [R]; independent attack pass found no exploitable cross-tenant read or write [A] |
| AUTH-NFR-02 Passwords only in Auth; httpOnly cookies | Met | Cookie flags HttpOnly, Secure (production), SameSite=Lax after sign-up, login, refresh, sign-out, unreadable by script, no browser client in bundle (E2E `auth-platform-guarantees.spec.ts`); no password in logs (`auth-no-leakage.spec.ts`) [R][O]; security pass confirms flags, no password or token in app, Auth or DB logs (6.11), no secret in `src/` or client chunks (6.12) [A] |
| AUTH-NFR-03 One shared Zod schema, jitless, CSP fixture | Met | Unit table tests on the schema; zero CSP violations on the new forms with the base fixture [R][O]. The "import `@/lib/zod-jitless` first" rule has no dedicated test (the CSP E2E would fail without it) [R] |
| AUTH-NFR-04 WCAG AA, light and dark | Met | axe on the three screens at 1280 and 375, light and dark, plus error states and skeleton; keyboard order and focus tests [R][O]. Designer found no contrast or ring problem (D-4 is a capture artifact, rings at least 3:1) [A] |
| AUTH-NFR-05 375px and 1280px; reflow at 320px | Met | No horizontal scroll and usable at 320, 375, 1280; 100-character names keep "Log out" visible [R][O]; designer saw no scroll in the states viewed [A] |
| AUTH-NFR-06 Quality gates | Met | lint, typecheck, `test` 803, `test:db` 578, `test:e2e` 317, build: all exit 0 [O]. Flaky tests found and fixed (AUTH-T-48, T-49); none across two E2E runs [A] |
| AUTH-NFR-07 Extensibility | Met (review) | Review at acceptance by reading: architect final check confirms the trigger needs a metadata branch for invitations and OAuth, that adding `memberships.role` is additive (trigger then sets the role explicitly), and that no existing table needs restructuring [R: ADR 0017 and 0019 confirmations, `backlog.md`]. Section 9 design adds tables and a function only. **Orchestrator to confirm with the `git diff` of the existing tables** (the epic should not alter tables from epics 001 and 002) |
| AUTH-NFR-08 Config values | Met (local); **cloud half deferred** | Local half: `tests/scripts/supabase-auth-config.test.ts` asserts `minimum_password_length = 8` and `enable_confirmations = false` [R][O]. **Deferred:** the same values in every cloud Supabase project are items on the pre-deploy checklist in `README.md` ("Pre-deploy checklist (cloud Supabase)") and `docs/architecture.md` [R]; no cloud project exists |

## Deferred items

| Item | Where tracked | Needs |
|------|---------------|-------|
| Cloud half of AUTH-NFR-08: minimum password length 8 and email confirmations off in every cloud project | README and `docs/architecture.md` pre-deploy checklists | Product Owner accepts deferral; done at first deploy |
| Cloud recheck that the `handle_new_user` trigger works with the migration role (not a superuser in the cloud) | Same checklists, ADR 0017 | At first deploy |
| Cloud rate limits and IP behavior; limiter decision | Same checklists; `backlog.md` (decision D6, known gap) | Later epic with its own ADR |
| Cloud signing keys (security finding F4): asymmetric signing keys, legacy JWT secret private or rotated, never reuse local keys | Added to both checklists and `backlog.md` in this task | At first deploy |
| Data API disabled in the cloud project (security pass, section 2) | Not on the checklist yet; the local stack has no Data API container, and the grants (SELECT only, anon nothing) hold on their own | Product Owner decides whether to add a checklist line |
| Real CI run on `main` after push | Orchestrator | Push and verify |

## Security findings (AUTH-T-44, `security-verification.md`, fresh tester) [A]

Verdict of the security pass: no exploitable finding against the application. Dispositions:

| ID | Severity | Disposition |
|----|----------|-------------|
| F1 Login timing reveals email existence | Low | Accepted with the Q1 oracle; revisit with rate limiting. In `backlog.md` |
| F2 GoTrue user-update endpoint open (email change, `user_metadata` writable) | Low now | Known gap of AUTH-FR-09, already in `backlog.md`; note for invitations: never trust post-sign-up metadata for role or tenant |
| F3 Concurrent duplicate sign-ups: raw GoTrue returns 500 with the constraint name to the losers | Info | Data correct; the app maps it to the generic or email-exists error per spec; covered by the concurrency test (AUTH-FL-01-AC-14). In `backlog.md` |
| F4 HS256 forgery with the public local JWT secret rendered another user's dashboard | Info locally, High if mishandled in the cloud | Pre-deploy checklist line added to `README.md` and `docs/architecture.md` (both checklists exist); entry in `backlog.md` |
| F5 Server Actions accept requests without `Origin` (foreign origin rejected) | Info | No action; `backlog.md` |
| F6 `service_role` keeps default rights | Info | No action; the app never uses the secret key; `backlog.md` |
| F7 Signed-out redirect response carries a title only | Info | No action; `backlog.md` |

Not verified by the security pass: PostgREST with the Data API running, Realtime and Storage, confirming a pending email change through the mailed link, a new password through `PUT /auth/v1/user`, the concurrent duplicate through the Server Action, cloud configuration, brute force.

## Designer comparison (AUTH-T-45, `designer-comparison.md`) [A]

No must-fix item. Accepted deviations (classed "acceptable" by the designer; they are the designer's judgment, not yet the Product Owner's):

| ID | Deviation | Effect |
|----|-----------|--------|
| D-1 | Sign-up first and last name are one column at 1280px; wireframe 1.2 draws two columns from `sm` | Designer suggests updating the wireframe, not the code |
| D-2 | Auth card footer prompt and link stack on two lines at all widths; wireframes draw one line on desktop | Consistent across both screens; polish item in `backlog.md` |
| D-3 | Sonner close button sits top-left (library default); wireframe 3.3 draws `[x]` right | Same global toast provider as DS 4.9 |

The designer also lists D-4 (focus ring captured black or white in some Tab shots, most likely the `outline-color` transition frame; rings are visible at 3:1 or better); it is noted in `backlog.md` as "verify".

**Residual caveats (honest, not defects found):**

- G-1: sign-up empty-submit at 1280, light and dark, showed only the first error and no ring in the screenshots; not judged. E2E asserts the submit-empty behavior.
- G-2: dashboard loading skeleton blocks not visible in any screenshot (captured inside the 300 ms reveal delay); not visually judged. The behavior is covered by `auth-slow-dashboard.spec.ts` (shell shown, skeleton, no form flash, axe in both modes) [R].
- G-3: dashboard first Tab stop seen as wordmark or hamburger, skip link not visible; likely one Tab late. The E2E tab-order test asserts skip link first [R].
- G-4: focus on the sign-up form-level Alert cannot be seen in a still; covered by the AC-6 E2E test.
- Submitting states ("Creating account...", "Logging in...", "Logging out...") were not captured, so no visual verdict exists for them; the source and tests cover the behavior.
- The designer viewed about 45 of 134 screenshots (source for the rest); several states were seen at one width or scheme only.

## Test-coverage notes [R]

- `ac-coverage.md` maps every AC and NFR to a test or named check; gaps G1 and G2 were closed by AUTH-T-50 (`tests/db/redirect-signed-in-visitor.test.ts`, "Auth outage on submit" in `tests/db/sign-up-atomicity.test.ts`). G3 (AUTH-FL-03-AC-6 on `/dashboard` is covered at integration, not E2E, because the test stubs `fetch` in-process and does not prove how Next renders the thrown error as the 500 page) is an accepted limit. G4 (mislabelled AC numbers in some E2E titles) is in `backlog.md`.
- The coverage map was written before the designer comparison and this acceptance; its "pending" rows for AUTH-FR-14 and AUTH-NFR-07 are closed here.

## Backlog check (`backlog.md`) [R]

| Required content | Present |
|------------------|---------|
| Rate-limiting gap (D6) with the spike 3 outcome | Yes (first entry) |
| AUTH-FR-09 GoTrue user-update gap | Yes (second entry, plus F2) |
| Non-blocking findings | Yes: AUTH-T-42 items (`connect-src` still lists the Supabase origin; optional `memberships` import lint selector; `role`/invitation note), G4 mislabelled titles, E2E copy-import `eslint-disable`, sign-up happy-path assertion TODO, security findings F1 to F7, designer items D-1 to D-4 and G-1 to G-4 re-captures, docs drift (architecture pre-deploy item (2) still says "72 byte password rule"; product rule is 18 characters) |
| Flaky `set-updated-at` test | Yes, marked fixed (AUTH-T-48) |

## Open items for the Product Owner

1. **Sign off the epic** ("accepted pending Product Owner sign-off"); this document does not replace it.
2. **Accept the known gaps as deferred:** rate limiting (D6), the GoTrue user-update endpoint (AUTH-FR-09, F2), login timing (F1), and the cloud half of AUTH-NFR-08 with the other pre-deploy items.
3. **Wireframes:** decide whether to update wireframe 1.2 (D-1, single-column names) and the footer lines and close-button position (D-2, D-3), or keep the implementation as the reference. The wireframes are the Product Owner's contract, so the deviations are accepted only when the Product Owner says so.
4. **Residual visual caveats (G-1 to G-4, submitting states):** accept as covered by tests, or ask for the optional re-captures (cheap, no code change).
5. **Data API checklist line:** add "Data API disabled in the cloud project" to the pre-deploy checklist? Recommendation: yes (one line).

## Retrospective (short)

- Worked: spikes first (the 72-byte, concurrent-duplicate and cookie findings changed the design cheaply); one fresh-tester security pass found no exploitable issue; the coverage map caught two real gaps (G1, G2) that became a fix task before acceptance.
- Worked: the Product Owner's late password decision (18 characters) was absorbed by one fix task because limits live in one shared schema.
- Change: AC numbers drifted between spec and E2E titles; have the tester check titles against `spec.md` IDs when writing the test. Capture designer screenshots only after the settle time (300 ms skeleton, focus transitions) and include the submitting states.
- Change: `ac-coverage.md` and `designer-comparison.md` finished before acceptance but left "pending" rows; schedule T-45 and T-46 before the map is final, or accept that acceptance closes them.
- Change: when a decision (here the password limit) changes after the spec, grep stale wording across `docs/` at once (the architecture pre-deploy item still says "72 byte").

## Status

AUTH-T-46 done (this document, `specs/README.md` status, `backlog.md`, checklist line for F4 in `README.md` and `docs/architecture.md`). Epic 003: **accepted pending Product Owner sign-off**.
