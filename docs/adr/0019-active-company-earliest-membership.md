# 0019. Active company is the earliest membership (amends ADR 0005)

Status: Accepted
Date: 2026-11-13
Epic: 003-auth-memberships

## Context
ADR 0005 says the active tenant is explicit request context, validated on every request, and "never inferred from the user's only tenant". Epic 003 keeps `/dashboard` (no tenant in the URL), drops the company switcher and a default company, and the top bar must show the company name. Nothing yet says where the dashboard gets its company. A user has exactly one company in this epic.

## Options considered
1. **One function returns the user's earliest membership.** A single function in `tenants` (for example `getActiveTenant(ctx)`) selects it through RLS and is the only place that encodes the rule. Pros: minimal, isolated, RLS still enforces membership. Cons: it is an inference, which ADR 0005 forbids in general.
2. **Active-company cookie set at sign-up and login**, validated against memberships on every request. Follows ADR 0005 literally; more code now for a switcher that does not exist.
3. **Company in the URL** (`/t/<id>/dashboard`). Changes the approved `/dashboard` path.

## Decision
Option 1, as a bounded amendment to ADR 0005 for this epic only.
- `getActiveTenant(ctx)` in the `tenants` module selects the earliest membership (by `memberships.created_at`, tie-break `tenant_id`, since `memberships` has no `id` column) of the verified user and is the only code that encodes this rule. Pages obtain `ctx` from `auth` and pass it in; modules do not import each other.
- A user with no membership or no profile gets the platform error page on `/dashboard`, with no content leak (D7).
- ADR 0005's other rules stand: tenant-owned tables carry `tenant_id` and RLS, membership checks use `SECURITY DEFINER` helpers, authorization is re-checked in server code. `public.is_tenant_member(uuid)` is created now as the policy template.
- The rule is replaced, with no table change, by a validated cookie or path segment plus a default-company column when the switcher epic arrives; that replacement supersedes this ADR.

## Consequences
- Positive: no new request-context mechanism now; the future change touches one function.
- Negative: until then, a user with several memberships (not creatable in this epic) would always land on the earliest. Code must not call the rule from anywhere but `getActiveTenant`.
- Revisit when the switcher or invitations make a second membership possible.

## References
- ADR 0005; specs/003-auth-memberships/reviews/architect.md (Question 3) and questions.md (D3)

## Confirmation (AUTH-T-42, 2026-11-16): final check
`getActiveTenant` is the only code that orders memberships; the dashboard layout reaches it through `requireActiveTenant` (a cached outcome mapper) and the page does not re-derive it. Modules do not import each other (lint rule f and a grep of `src/modules` agree). Adding `role` does not touch this rule or the policies. Residual risk: nothing prevents another module from querying `memberships` directly; kept as a review convention until the switcher epic replaces the rule. No ADR change.
