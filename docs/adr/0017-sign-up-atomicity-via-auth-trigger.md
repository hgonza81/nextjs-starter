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

## Spike outcome (AUTH-T-04, 2026-11-13)

Setup: local stack (GoTrue via `supabase start`; `supabase-js` 2.119.0), scratch `public.spike_fn()` (`SECURITY DEFINER`, `search_path = ''`, raises when `raw_user_meta_data->>'fail' = '1'`, otherwise inserts into a scratch table) and `AFTER INSERT` trigger on `auth.users`, created with `docker exec supabase_db_nextjs-starter psql -U postgres`. Calls: `POST $API_URL/auth/v1/signup` with the anon key, and `supabase.auth.signUp` from a Node script. Everything scratch was removed and the database restored with `pnpm db:reset`. The design holds: no item contradicts the ADR.

Important: `supabase-js` sends `X-Supabase-Api-Version: 2024-01-01`, which changes the error body GoTrue returns. Results below are given for the app path (with the header, via `supabase-js`); raw calls without the header are noted where they differ.

1. **Trigger failure rolls the user back.** Result: after the trigger raised, `select count(*) from auth.users where email = ...` returned 0. Response with the header: HTTP 500, body `{"code":"unexpected_failure","message":"Database error saving new user"}`; `supabase-js` surfaces `AuthRetryableFetchError`, `status 500`, `code undefined`, message "Database error saving new user". Without the header, GoTrue forwards the raw database error (`{"code":"P0001","message":"spike boom"}`). Consequence: atomicity confirmed. The app maps any status 500 sign-up error to the generic form-level error. A direct caller (no header) sees the raw exception text and SQLSTATE, so exception messages raised in `handle_new_user` must never contain sensitive data or other users' data (AUTH-NFR-01); keep them short and fixed.
2. **Duplicate email is stable.** Result: HTTP 422, `error_code`/`code` `user_already_exists`, message "User already registered"; `supabase-js`: `AuthApiError`, `status 422`, `code 'user_already_exists'`. Same for an existing email in a different case. Consequence: map `code === 'user_already_exists'` (status 422) to the duplicate-email message; nothing else.
3. **Concurrent sign-ups of the same new email are stable but not distinguishable.** Result: 3 rounds of 10 simultaneous calls (curl) and one round of 5 (`supabase-js`): exactly one succeeds (200) in every round, all others fail with HTTP 500. Without the version header the body shows `23505 duplicate key value violates unique constraint "users_email_partial_key"`; with the header (the app path) it is the same `unexpected_failure` / "Database error saving new user" as a trigger failure (`AuthRetryableFetchError`, `code undefined`). Consequence: the app cannot tell a concurrency loser from a trigger failure, and must not try (never match on message text). Both map to the generic form-level error ("something went wrong, try again"); a retry then gets `user_already_exists` and the normal duplicate message. No account can be created twice and no orphan is left. AUTH-FL-01 tests for concurrency must assert "one account, the others a generic error", not a duplicate-email message.
4. **Email case is normalized.** Result: `Ana@x.com` stored as `ana@x.com` (`select email from auth.users`); signing up `ana@x.com` afterwards returned `user_already_exists`. Consequence: no app-side lowercasing is needed for storage or duplicate detection; the Zod email schema may still `trim()` and lowercase for consistency.
5. **Password limit is 72 bytes, enforced by GoTrue, spaces kept.** Result: 72 ASCII chars accepted (200); 73 rejected (HTTP 400, `validation_failed`, "Password cannot be longer than 72 characters"); 37 two-byte characters (37 chars, 74 bytes) rejected with the same error, 36 two-byte characters (72 bytes) accepted: the limit counts bytes although the message says characters. Minimum 8 enforced (7 chars: HTTP 422 `weak_password`, reasons `["length"]`). A password `"  pw with spaces 12  "` signed up, and login with the exact string succeeded while the trimmed string failed with `invalid_credentials`: GoTrue stores it unchanged. Consequence: the Zod schema must measure `TextEncoder` byte length (max 72), not string length, and must not trim passwords; map `validation_failed` and `weak_password` only as a defensive fallback (Zod should catch them first).
6. **Migration owner can create the trigger; definer function works.** Result: `create trigger ... on auth.users` succeeded as `postgres` (local `auth.users` is owned by `supabase_auth_admin`; `postgres` is superuser locally). The `SECURITY DEFINER` function with `search_path = ''` and fully qualified names ran inside GoTrue's insert, `current_user` inside it was `postgres` (the function owner). Consequence: ADR design works as written locally; the cloud project (not yet existing) must be rechecked once, because there `postgres` is not a superuser (Supabase documents the same trigger pattern as supported).

Error codes the app must map for sign-up: `user_already_exists` (422) to duplicate email; any other failure, including status 500 (`unexpected_failure`, no code in `supabase-js`), to the generic form-level error; `validation_failed` and `weak_password` as defensive fallbacks only.

## Amendment (AUTH-T-07, 2026-11-13): decisions after the spike
The spike confirmed the design; nothing is reversed. Decisions:
- **Error mapping.** Only `code === "user_already_exists"` (422) is the email-exists message. All else (including HTTP 500, which a trigger failure and the loser of a concurrent duplicate sign-up share) is the generic form-level error. Message text is never matched. Concurrency guarantee: exactly one account; the other requests get the email-exists message or the generic error (a retry gets email-exists). The wording of AUTH-FL-01-AC-14 ("the other request gets the email-exists error") is stricter than this and needs the Product Owner's confirmation (reported with the task).
- **Password.** 72 is a byte limit enforced by GoTrue; Zod never trims.
- **Amendment (AUTH-T-47, 2026-11-13): password maximum is 18 characters.** The byte limit stays the reason: the Product Owner set the product limit at 18 characters (Unicode code points). Since a code point is at most 4 UTF-8 bytes, 18 of them are at most 72 bytes, so GoTrue's limit can never be exceeded and Zod no longer counts bytes (the `TextEncoder` rule of spike item 5 is superseded; the spike result above stays as evidence). It is not re-checked by our trigger (the password is not visible to it).
- **Fixed exception texts.** Raw GoTrue calls forward the database error text; `handle_new_user` raises only fixed, value-free messages and validates before inserting.
- **Metadata keys** are `first_name`, `last_name`, `company_name` (see `docs/architecture.md`, "Sign-up metadata contract").
- **Cloud recheck.** The trigger was verified locally, where `postgres` is a superuser. A one-time recheck on the cloud project is a pre-deploy checklist item (T-41); if it fails, the trigger must be created through the dashboard/SQL editor role or the design revisited in a new ADR.

## Confirmation (AUTH-T-13, 2026-11-13): migrations reviewed
`20261113140000_handle_new_user_trigger.sql` matches this ADR and its amendment: `SECURITY DEFINER`, `search_path = ''`, execute revoked from public, anon and authenticated, validation before any insert, one fixed value-free exception text (`invalid signup metadata`, SQLSTATE 22023), metadata read by key name. Table CHECKs use `btrim` (spaces only) while the function trims all `\s`; this is intentional, the function trims first so the CHECKs only see clean values. No ADR change. Backlog notes: the trigger rejects any `auth.users` insert lacking the three keys, so the invitation epic (or OAuth/admin-created users) must add a metadata branch in `handle_new_user` in the same migration that enables that path; the cloud recheck stays in T-41.

## Confirmation (AUTH-T-42, 2026-11-16): final check
The shipped `handle_new_user` and the sign-up action match this ADR and its amendments: atomic through the trigger, only `user_already_exists` mapped, no Auth or database text forwarded, one fixed exception text. Extensibility: invitations, OAuth and admin-created users need a metadata branch in the same migration that enables them (the function currently rejects any insert without the three keys, which is the safe default). Adding `memberships.role` is additive, but the trigger must then set the role explicitly. No ADR change.
