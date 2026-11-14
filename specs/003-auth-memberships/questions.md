# 003 — Auth and Memberships: questions and decisions

Stage 5. Sources: `reviews/architect.md`, `reviews/tester.md`. On 2026-11-13 the Product Owner delegated the answers to the orchestrator ("answer everything yourself, I'll take the advice"). Every answer below is the reviewers' recommendation. The Product Owner can revert any of them; ✋ the spec is still approved by the Product Owner.

## Decisions

| # | Topic | Decision | Source |
|---|-------|----------|--------|
| D1 | Sign-up atomicity (blocker) | A `SECURITY DEFINER` trigger on `auth.users` creates profile, tenant and membership in the same transaction as the Auth user, validating the sign-up metadata in the database. Hard to reverse: gets an ADR. | architect Q1 |
| D2 | Session model (blocker) | Server-only Auth: no browser Supabase client; cookies forced `httpOnly` and `SameSite=Lax` in `setAll`. Authorization uses `getUser()`. Gets an ADR. | architect Q2 |
| D3 | Active company on `/dashboard` | The earliest membership, resolved by a single function. Small amendment to ADR 0005 (an ADR). | architect Q3 |
| D4 | Input limits | Trim, count Unicode characters. First and last name 1 to 100; company name 2 to 100 (as required); email at most 254; password 8 to 72. Enforced in Zod and in the database. Resolves the tester's normalization question and the `config.toml` minimum password length (6 becomes 8). | architect Q4, tester Q4 |
| D5 | E2E environment | A second Playwright project against local Supabase (database and Auth), and `gotrue` enabled in CI. | tester Q1 |
| D6 | Rate limiting | Not in this epic. Recorded in `backlog.md` as a known gap; a spike checks which IP GoTrue rate-limits. | tester Q2 |
| D7 | User with no membership or profile | `/dashboard` shows the platform error page (no content leak). | tester Q3 |

## Accepted without a question (important findings that go into the spec)

- Tables are write-closed: `authenticated` gets `SELECT` only on `profiles`, `tenants`, `memberships`; writes happen only in definer functions. `is_tenant_member()` is created now as the policy template. RLS allow/deny matrix is a spec section.
- `updated_at` and trigger on `profiles` and `tenants`; allowlist entries on `memberships`; `memberships.user_id` and `tenants.created_by` reference `profiles(id)`, `created_by` nullable with `SET NULL`; new `tenant_id` guard rule exempts `tenants` and `profiles`; a `tests/db` case asserts the trigger.
- Q1 enumeration trade-off accepted (flows decision); duplicates are detected from the Auth error code only.
- Email normalized with `trim().toLowerCase()`; a spike confirms GoTrue normalizes case itself.
- Auth outage during `/dashboard` shows the error page; during login or sign-up it is the form-level error.
- Modules do not import each other; `auth` owns `VerifiedContext` and `defineAuthedAction`; client factories in `src/lib/supabase/`.
- Failure-injection seams for sign-up, login and sign-out failures (tester finding).

## Spikes (first tasks of the spec)

1. Trigger atomicity through real GoTrue.
2. `httpOnly` cookies set through `setAll`.
3. Which IP GoTrue rate-limits when called from the Next server; GoTrue email case handling.

## Decisions taken by default

D4 maximums and D6 are low impact and reversible.
