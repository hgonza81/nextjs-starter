import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Browser } from "@playwright/test";
import postgres from "postgres";

// `copy.ts` is dependency-free and written to be shared with tests (AUTH-FR-14);
// the public API pulls in server-only code that Playwright cannot load.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../../src/modules/auth/copy";
import { newId, randomSuffix, uniqueEmail } from "../../utils/ids";
import { resolveLocalSupabase } from "./local-supabase";

// Per-test user factory for the `auth` E2E project and integration tests
// (AUTH-T-03). Every call makes a NEW confirmed user with a unique email;
// `dispose` deletes it through the admin API. There is no shared demo user.
//
// The user is created through the admin API, not the sign-up screen, so
// tests of other flows do not depend on sign-up. The `handle_new_user` trigger
// (AUTH-T-09) rejects a user without valid `first_name`, `last_name` and
// `company_name` metadata, so all three are always sent.

export type AuthTestUser = {
  id: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  companyName: string;
  /** Deletes the user and the tenants they created (memberships cascade). Safe to call twice. */
  dispose: () => Promise<void>;
};

let adminClient: SupabaseClient | undefined;

/**
 * Runs one statement on a short-lived superuser connection (the Data API is
 * disabled) and closes it, so callers never have to.
 */
async function withAdminSql<T>(
  run: (sql: postgres.Sql) => Promise<T>,
): Promise<T> {
  const sql = postgres(resolveLocalSupabase().databaseMigrationUrl, {
    max: 1,
    onnotice: () => {},
  });
  try {
    return await run(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Ids of the tenants a user created. `tenants.created_by` becomes null when
 * the user is deleted, so they must be read BEFORE the user is removed.
 */
function tenantIdsCreatedBy(userId: string): Promise<string[]> {
  return withAdminSql(async (sql) => {
    const rows = await sql<{ id: string }[]>`
      select id from public.tenants where created_by = ${userId}`;
    return rows.map((row) => row.id);
  });
}

async function deleteTenants(tenantIds: string[]): Promise<void> {
  if (tenantIds.length === 0) return;
  await withAdminSql((sql) =>
    sql`delete from public.tenants where id in ${sql(tenantIds)}`.then(
      () => undefined,
    ),
  );
}

/** Service-role client. ONLY for test setup and teardown; bypasses RLS. */
export function adminAuthClient(): SupabaseClient {
  if (adminClient === undefined) {
    const { url, serviceRoleKey } = resolveLocalSupabase();
    adminClient = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return adminClient;
}

export async function createAuthTestUser(
  overrides: {
    email?: string;
    password?: string;
    firstName?: string;
    lastName?: string;
    companyName?: string;
  } = {},
): Promise<AuthTestUser> {
  const email = overrides.email ?? uniqueEmail("e2e");
  const password = overrides.password ?? `Pw-${randomSuffix(8)}-${newId()}`;
  const firstName = overrides.firstName ?? "Test";
  const lastName = overrides.lastName ?? `User ${randomSuffix(4)}`;
  const companyName = overrides.companyName ?? `Company ${randomSuffix(4)}`;

  const { data, error } = await adminAuthClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      first_name: firstName,
      last_name: lastName,
      company_name: companyName,
    },
  });
  if (error || !data.user) {
    throw new Error(
      `createAuthTestUser failed: ${error?.message ?? "no user"}`,
    );
  }
  const id = data.user.id;

  let disposed = false;
  return {
    id,
    email,
    password,
    firstName,
    lastName,
    companyName,
    dispose: async () => {
      if (disposed) return;
      disposed = true;
      const tenantIds = await tenantIdsCreatedBy(id);
      const { error: deleteError } =
        await adminAuthClient().auth.admin.deleteUser(id);
      // "User not found" means it is already gone, which is the goal.
      if (deleteError && deleteError.status !== 404) {
        throw new Error(`dispose failed: ${deleteError.message}`);
      }
      await deleteTenants(tenantIds);
    },
  };
}

/** Number of Auth users with this email (case-insensitive), straight from the database. */
export async function countUsersByEmail(email: string): Promise<number> {
  return withAdminSql(async (sql) => {
    const rows = await sql<{ n: number }[]>`
      select count(*)::int as n from auth.users where lower(email) = lower(${email})`;
    return rows[0]?.n ?? 0;
  });
}

/**
 * Deletes a user that the app created (through the sign-up screen) and the
 * tenants they created. Safe when no such user exists, so a test can call it
 * unconditionally in cleanup.
 */
export async function disposeUserByEmail(email: string): Promise<void> {
  const ids = await withAdminSql(async (sql) => {
    const rows = await sql<{ id: string }[]>`
      select id from auth.users where lower(email) = lower(${email})`;
    return rows.map((row) => row.id);
  });
  for (const id of ids) {
    const tenantIds = await tenantIdsCreatedBy(id);
    const { error } = await adminAuthClient().auth.admin.deleteUser(id);
    if (error && error.status !== 404) {
      throw new Error(`disposeUserByEmail failed: ${error.message}`);
    }
    await deleteTenants(tenantIds);
  }
}

/** True while the user exists in Auth (used to prove cleanup). */
export async function authUserExists(id: string): Promise<boolean> {
  const { data, error } = await adminAuthClient().auth.admin.getUserById(id);
  if (error) {
    if (error.status === 404) return false;
    throw new Error(`authUserExists failed: ${error.message}`);
  }
  return data.user !== null;
}

/**
 * Signs the user in through the real /login screen in a fresh context and
 * saves the storage state to `path`, so dashboard tests can reuse it
 * (`test.use({ storageState: path })`). Call once per worker or per test.
 *
 * Uses the real login form's labels from the shared copy constants.
 */
export async function saveSignedInState(
  browser: Browser,
  baseURL: string,
  user: Pick<AuthTestUser, "email" | "password">,
  path: string,
): Promise<void> {
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(authCopy.shared.emailLabel).fill(user.email);
    await page
      .getByLabel(authCopy.shared.passwordLabel, { exact: true })
      .fill(user.password);
    await page.getByRole("button", { name: authCopy.login.submit }).click();
    await page.waitForURL("**/dashboard");
    await context.storageState({ path });
  } finally {
    await context.close();
  }
}

/**
 * Deletes the user's membership rows (the "no membership" broken state,
 * AUTH-FL-03-AC-8). The sign-up trigger never produces this state; a test
 * has to create it with the admin connection.
 */
export async function deleteMembershipsOf(userId: string): Promise<void> {
  await withAdminSql((sql) =>
    sql`delete from public.memberships where user_id = ${userId}`.then(
      () => undefined,
    ),
  );
}

/**
 * Deletes the user's profile (the "no profile" broken state). The companies
 * the user created go first (their `created_by` would otherwise be nulled and
 * cleanup could not find them); the membership cascades with the profile.
 */
export async function deleteProfileAndTenantsOf(userId: string): Promise<void> {
  const tenantIds = await tenantIdsCreatedBy(userId);
  await deleteTenants(tenantIds);
  await withAdminSql((sql) =>
    sql`delete from public.profiles where id = ${userId}`.then(() => undefined),
  );
}

/**
 * Makes every read of `public.profiles` wait, by holding an ACCESS EXCLUSIVE
 * table lock in an open transaction, until the returned function is called.
 * This is how a test slows the dashboard page down (its profile read) without
 * production code, so the route skeleton is on screen (AUTH-FL-03-AC-10).
 * Other tests that read profiles in the meantime only wait; call the release
 * function in `finally` and keep the hold short.
 */
export async function holdProfilesLock(): Promise<() => Promise<void>> {
  const sql = postgres(resolveLocalSupabase().databaseMigrationUrl, {
    max: 1,
    onnotice: () => {},
  });
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markLocked: () => void = () => {};
  const locked = new Promise<void>((resolve) => {
    markLocked = resolve;
  });
  const transaction = sql.begin(async (tx) => {
    // Fail loudly instead of queueing every other profile read behind us.
    await tx`set local lock_timeout = '5s'`;
    await tx`lock table public.profiles in access exclusive mode`;
    markLocked();
    await gate;
  });
  // A failed lock must not leave `locked` pending forever.
  await Promise.race([locked, transaction]);
  return async () => {
    release();
    await transaction;
    await sql.end({ timeout: 5 });
  };
}
