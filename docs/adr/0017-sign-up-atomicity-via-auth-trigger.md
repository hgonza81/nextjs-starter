# 0017. Sign-up atomicity through a SECURITY DEFINER trigger on auth.users

Status: Accepted
Date: 2026-11-13
Epic: 003-auth-memberships

## Context
Sign-up must create the Auth user, the profile, the tenant (company) and the membership as one unit, with no orphan records (AUTH-FR-04, AUTH-BR-08, AUTH-FL-01-AC-9; ADR 0005 requires tenant, membership and profile creation to be atomic). The Auth user is written by GoTrue, outside our Drizzle transaction, so a single `withRls` call cannot cover it. The anon key is public, so anyone can also call the GoTrue sign-up endpoint directly with arbitrary `user_metadata`, bypassing our Zod validation (AUTH-NFR-01).

## Options considered
1. **`AFTER INSERT` trigger on `auth.users` (`SECURITY DEFINER`).** Creates profile, tenant and membership in the same transaction as GoTrue's insert; any failure rolls back the Auth user. Pros: truly atomic, no secret, no cleanup code, validates metadata for every entry point. Cons: logic lives in a migration; GoTrue's error on a trigger failure is generic; the trigger fires for every future way of creating a user.
2. **Two steps in the app with compensation.** Call Auth, then write the rest, deleting the user if that fails. Cons: needs the service-role key, not atomic if the cleanup fails, leaves orphans.
3. **Create everything with the service-role key and a compensating delete.** Same weakness; the key lives in the app.
4. **Supabase Auth Hook.** Rejected: hooks run around token issuance, not as part of the user insert transaction; no atomicity guarantee for our rows.

## Decision
Option 1. One forward-only migration adds `public.handle_new_user()` (`SECURITY DEFINER`, `search_path = ''`, owned by `postgres`, no execute grant to `authenticated` or `anon`) and an `AFTER INSERT` trigger on `auth.users`.
- It reads first name, last name and company name from `raw_user_meta_data`, validates them in the database (trimmed Unicode length: names 1 to 100, company 2 to 100; a missing value raises), then inserts the profile, the tenant (`created_by` = the user) and the membership.
- Metadata is never trusted beyond those constraints (`CHECK` constraints on the tables back the function). Every auth user therefore always has a profile, a tenant and a membership.
- The app validates with Zod first, so a trigger failure is only the unexpected-error path (form-level error, AUTH-FL-01 D).
- Duplicate email is detected from the Auth error code, never from a unique constraint of ours (no unique on `tenants.name` or a slug: it would be a second enumeration oracle).
- The three tables are write-closed: `authenticated` gets `SELECT` only; writes happen only in definer functions.
- A `tests/db` case asserts the trigger exists and that bad or missing metadata leaves no user, profile, tenant or membership (the drift check and Drizzle pull ignore triggers).
- First task of the spec is a spike through real GoTrue (needs `gotrue` in local and CI stacks): confirm atomic rollback, the exact error on trigger failure, and the duplicate-email error code (`user_already_exists`).

## Consequences
- Positive: no orphans, no service-role key, one validation point for the public Auth endpoint. Invitations later add a different path through the same function (additive migration).
- Negative: the trigger fires for every user creation (invitations, OAuth, admin create), so those paths must branch on metadata and not create a company; the function must stay flexible about that (AUTH-NFR-07). The Auth error on trigger failure is generic. Business logic in SQL needs `tests/db` coverage. Verified locally only; the cloud project does not exist yet.
- A tenant whose last member is deleted remains as an empty row (acceptable for the MVP; handled with account deletion).
- Revisit if GoTrue stops running triggers in the insert transaction, or if sign-up needs external calls (email provider, billing) that cannot live in a transaction.

## References
- specs/003-auth-memberships/reviews/architect.md (Question 1, proposals) and questions.md (D1)
- ADR 0003, 0005, 0012; Supabase docs on managing user data with triggers on `auth.users`
