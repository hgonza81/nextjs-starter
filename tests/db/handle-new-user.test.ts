import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { adminAuthClient } from "../e2e/helpers/auth-users";
import { resolveLocalSupabase } from "../e2e/helpers/local-supabase";
import { adminSql, closeAdmin } from "../utils/admin";
import { randomSuffix, uniqueEmail } from "../utils/ids";

/**
 * AUTH-T-12: the `handle_new_user` trigger and atomicity at database level
 * (AUTH-FR-04, AUTH-FR-10, AUTH-FL-07-AC-6, AUTH-FL-01-AC-11, AC-12 database
 * half, AC-17).
 *
 * Every user is created through real GoTrue, so the trigger runs inside
 * GoTrue's own insert into `auth.users`. Per-step failures use mechanism (a)
 * of docs/architecture.md "Test mechanisms (epic 003)": one temporary
 * `BEFORE INSERT` trigger per step, prefixed `zz_test_`, that raises only for a
 * user whose metadata carries `__fail_at = <step>`. They are dropped in
 * `finally` and again in `afterAll`. The file runs serially (one DB project).
 */

const STEPS = [
  { step: "auth_users", table: "auth.users", userIdColumn: "id" },
  { step: "profiles", table: "public.profiles", userIdColumn: "id" },
  { step: "tenants", table: "public.tenants", userIdColumn: "created_by" },
  { step: "memberships", table: "public.memberships", userIdColumn: "user_id" },
] as const;
type Step = (typeof STEPS)[number]["step"];

const FAIL_FN = "public.zz_test_fail_at";
const createdUserIds: string[] = [];
const createdTenantNames: string[] = [];

type Metadata = Record<string, unknown>;

function omit(metadata: Metadata, key: string): Metadata {
  return Object.fromEntries(
    Object.entries(metadata).filter(([name]) => name !== key),
  );
}

function validMetadata(): {
  metadata: Metadata;
  firstName: string;
  lastName: string;
  companyName: string;
} {
  const suffix = randomSuffix(6);
  const firstName = `Ana ${suffix}`;
  const lastName = `Perez ${suffix}`;
  const companyName = `Company ${suffix}`;
  createdTenantNames.push(companyName);
  return {
    metadata: {
      first_name: firstName,
      last_name: lastName,
      company_name: companyName,
    },
    firstName,
    lastName,
    companyName,
  };
}

/** Real GoTrue sign-up through the public endpoint, as the app does. */
function anonClient() {
  const { url, anonKey } = resolveLocalSupabase();
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function signUp(email: string, metadata: Metadata) {
  const result = await anonClient().auth.signUp({
    email,
    password: `Pw-${randomSuffix(8)}-aA1`,
    options: { data: metadata },
  });
  if (result.data.user) createdUserIds.push(result.data.user.id);
  return result;
}

async function countRows(email: string, companyName: string) {
  const admin = adminSql();
  const [users] = await admin<{ n: number }[]>`
    select count(*)::int as n from auth.users where email = ${email}`;
  const [profiles] = await admin<{ n: number }[]>`
    select count(*)::int as n from public.profiles p
    where p.last_name = ${companyName}`;
  const [tenants] = await admin<{ n: number }[]>`
    select count(*)::int as n from public.tenants where name = ${companyName}`;
  const [memberships] = await admin<{ n: number }[]>`
    select count(*)::int as n from public.memberships m
    join public.tenants t on t.id = m.tenant_id where t.name = ${companyName}`;
  return {
    users: users!.n,
    profiles: profiles!.n,
    tenants: tenants!.n,
    memberships: memberships!.n,
  };
}

async function installFailTriggers(): Promise<void> {
  const admin = adminSql();
  await admin.unsafe(`
    create or replace function ${FAIL_FN}() returns trigger
    language plpgsql as $f$
    declare
      user_id uuid := (to_jsonb(new) ->> tg_argv[1])::uuid;
      marker text;
    begin
      select raw_user_meta_data ->> '__fail_at' into marker
      from auth.users where id = user_id;
      if tg_argv[0] = 'auth_users' then
        marker := new.raw_user_meta_data ->> '__fail_at';
      end if;
      if marker = tg_argv[0] then
        raise exception 'zz_test injected failure at %', tg_argv[0];
      end if;
      return new;
    end;
    $f$`);
  for (const { step, table, userIdColumn } of STEPS) {
    await admin.unsafe(
      `create trigger zz_test_fail_${step} before insert on ${table}
       for each row execute function ${FAIL_FN}('${step}', '${userIdColumn}')`,
    );
  }
}

async function dropFailTriggers(): Promise<void> {
  const admin = adminSql();
  for (const { step, table } of STEPS) {
    await admin.unsafe(
      `drop trigger if exists zz_test_fail_${step} on ${table}`,
    );
  }
  await admin.unsafe(`drop function if exists ${FAIL_FN}()`);
}

async function leftoverTestTriggers() {
  return adminSql()<{ tgname: string }[]>`
    select tgname from pg_trigger where tgname like 'zz\_test\_%' escape '\'
      and not tgisinternal`;
}

beforeAll(async () => {
  await dropFailTriggers(); // a crashed earlier run must not leak into this one
});

afterEach(async () => {
  await dropFailTriggers();
});

afterAll(async () => {
  await dropFailTriggers();
  const admin = adminSql();
  for (const id of createdUserIds) {
    await adminAuthClient().auth.admin.deleteUser(id);
  }
  if (createdTenantNames.length > 0) {
    await admin`delete from public.tenants
      where name in ${admin(createdTenantNames)}`;
  }
  await closeAdmin();
});

describe("handle_new_user trigger", () => {
  it("AUTH-FL-07-AC-6: the trigger exists on auth.users, after insert, for each row", async () => {
    const rows = await adminSql()<
      { tgname: string; function_name: string; timing: number; level: number }[]
    >`
      select t.tgname, p.proname as function_name,
             (t.tgtype & 2) as timing, (t.tgtype & 1) as level
      from pg_trigger t
      join pg_proc p on p.oid = t.tgfoid
      where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal
        and p.proname = 'handle_new_user'`;

    expect(rows).toHaveLength(1);
    expect(rows[0]!.timing).toBe(0); // AFTER, not BEFORE
    expect(rows[0]!.level).toBe(1); // FOR EACH ROW
  });

  it("AUTH-FL-01-AC-17: valid metadata creates exactly one profile, tenant and membership as submitted", async () => {
    const { metadata, firstName, lastName, companyName } = validMetadata();
    const email = uniqueEmail("trigger");

    const { data, error } = await signUp(email, metadata);

    expect(error).toBeNull();
    const userId = data.user!.id;
    const admin = adminSql();
    const profiles = await admin`
      select id, first_name, last_name from public.profiles where id = ${userId}`;
    const tenants = await admin`
      select id, name, created_by from public.tenants where created_by = ${userId}`;
    const memberships = await admin`
      select tenant_id, user_id from public.memberships where user_id = ${userId}`;
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      id: userId,
      first_name: firstName,
      last_name: lastName,
    });
    expect(tenants).toHaveLength(1);
    expect(tenants[0]).toMatchObject({ name: companyName, created_by: userId });
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({
      user_id: userId,
      tenant_id: tenants[0]!.id,
    });
  });

  it("AUTH-FL-01-AC-17: surrounding whitespace is trimmed before storing", async () => {
    const { firstName, lastName, companyName } = validMetadata();
    const padded = {
      first_name: `  ${firstName}\t`,
      last_name: `\n${lastName}  `,
      company_name: ` ${companyName} `,
    };

    const { data, error } = await signUp(uniqueEmail("trim"), padded);

    expect(error).toBeNull();
    const [profile] = await adminSql()`
      select first_name, last_name from public.profiles where id = ${data.user!.id}`;
    const [tenant] = await adminSql()`
      select name from public.tenants where created_by = ${data.user!.id}`;
    expect(profile).toMatchObject({
      first_name: firstName,
      last_name: lastName,
    });
    expect(tenant).toMatchObject({ name: companyName });
  });

  it.each([
    ["first name of exactly 100 characters", { first_name: "a".repeat(100) }],
    ["last name of exactly 100 characters", { last_name: "b".repeat(100) }],
    [
      "company name of exactly 100 characters",
      { company_name: "c".repeat(100) },
    ],
    ["company name of exactly 2 characters", { company_name: "Co" }],
    ["first name of exactly 1 character", { first_name: "A" }],
    ["accented, apostrophe and hyphen names", { last_name: "O'Brien-Núñez" }],
  ] as [string, Metadata][])(
    "AUTH-FL-07-AC-6: accepts boundary value: %s",
    async (_label, override) => {
      const { metadata } = validMetadata();
      const merged = { ...metadata, ...override };
      if (typeof override.company_name === "string") {
        createdTenantNames.push(override.company_name);
      }

      const { data, error } = await signUp(uniqueEmail("boundary"), merged);

      expect(error).toBeNull();
      const [membership] = await adminSql()<{ n: number }[]>`
        select count(*)::int as n from public.memberships
        where user_id = ${data.user!.id}`;
      expect(membership!.n).toBe(1);
    },
  );

  const BAD_METADATA: [string, (m: Metadata) => Metadata][] = [
    ["no metadata at all", () => ({})],
    ["missing first name", (m) => omit(m, "first_name")],
    ["missing last name", (m) => omit(m, "last_name")],
    ["missing company name", (m) => omit(m, "company_name")],
    ["empty first name", (m) => ({ ...m, first_name: "" })],
    ["empty last name", (m) => ({ ...m, last_name: "" })],
    ["empty company name", (m) => ({ ...m, company_name: "" })],
    ["whitespace-only first name", (m) => ({ ...m, first_name: " \t\n " })],
    ["whitespace-only last name", (m) => ({ ...m, last_name: "   " })],
    ["whitespace-only company name", (m) => ({ ...m, company_name: "    " })],
    ["one-character company name", (m) => ({ ...m, company_name: "C" })],
    [
      "company of one character plus padding",
      (m) => ({ ...m, company_name: "  C  " }),
    ],
    [
      "over-length first name (101)",
      (m) => ({ ...m, first_name: "a".repeat(101) }),
    ],
    [
      "over-length last name (101)",
      (m) => ({ ...m, last_name: "b".repeat(101) }),
    ],
    [
      "over-length company name (101)",
      (m) => ({ ...m, company_name: "c".repeat(101) }),
    ],
    ["numeric first name", (m) => ({ ...m, first_name: 42 })],
    ["null last name", (m) => ({ ...m, last_name: null })],
    ["object company name", (m) => ({ ...m, company_name: { name: "x" } })],
  ];

  it.each(BAD_METADATA)(
    "AUTH-FL-07-AC-6: rejects %s and leaves no user, profile, tenant or membership",
    async (_label, mutate) => {
      const { metadata, lastName } = validMetadata();
      // Unique marker on every row-producing field that survives a mutation.
      const email = uniqueEmail("bad");
      const marked: Metadata = { ...metadata, last_name: lastName };

      const { data, error } = await signUp(email, mutate(marked));

      expect(error).not.toBeNull();
      expect(data.user).toBeNull();
      const admin = adminSql();
      const [users] = await admin<{ n: number }[]>`
        select count(*)::int as n from auth.users where email = ${email}`;
      expect(users!.n).toBe(0);
      // Nothing carrying this test's markers was written anywhere.
      const [profiles] = await admin<{ n: number }[]>`
        select count(*)::int as n from public.profiles where last_name = ${lastName}`;
      const [tenants] = await admin<{ n: number }[]>`
        select count(*)::int as n from public.tenants
        where name = ${String(marked.company_name)}`;
      expect(profiles!.n).toBe(0);
      expect(tenants!.n).toBe(0);
    },
  );

  it("AUTH-FL-07-AC-6: a direct GoTrue call without the version header is rejected and the body echoes no submitted value", async () => {
    const { url, anonKey } = resolveLocalSupabase();
    const secretCompany = `Secret ${randomSuffix(6)}`;
    const email = uniqueEmail("raw");

    const response = await fetch(`${url}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: anonKey, "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password: `Pw-${randomSuffix(8)}-aA1`,
        data: { first_name: "", last_name: "Zed", company_name: secretCompany },
      }),
    });

    const body = await response.text();
    expect(response.ok).toBe(false);
    expect(body).not.toContain(secretCompany);
    expect(body).not.toContain(email);
    const [users] = await adminSql()<{ n: number }[]>`
      select count(*)::int as n from auth.users where email = ${email}`;
    expect(users!.n).toBe(0);
  });
});

describe("profile schema", () => {
  it("AUTH-FL-01-AC-11: profiles has no email column", async () => {
    const columns = await adminSql()<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'`;

    const names = columns.map((c) => c.column_name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((c) => c.includes("email"))).toEqual([]);
    expect(names).toEqual(
      expect.arrayContaining(["id", "first_name", "last_name"]),
    );
  });
});

describe("per-step failure injection (database level)", () => {
  it.each(STEPS.map((s) => [s.step] as [Step]))(
    "AUTH-FL-01-AC-12: a failure at the %s insert rolls back all four tables and the email is reusable once the fault is removed",
    async (step) => {
      const { metadata, companyName } = validMetadata();
      const lastName = `Fail ${randomSuffix(6)}`;
      const email = uniqueEmail(`fail-${step}`);
      const withMarker = {
        ...metadata,
        last_name: lastName,
        __fail_at: step,
      };
      await installFailTriggers();

      try {
        const failed = await signUp(email, withMarker);

        expect(failed.error).not.toBeNull();
        expect(failed.data.user).toBeNull();
        const admin = adminSql();
        const counts = await countRows(email, companyName);
        const [profiles] = await admin<{ n: number }[]>`
          select count(*)::int as n from public.profiles
          where last_name = ${lastName}`;
        expect(counts).toEqual({
          users: 0,
          profiles: 0,
          tenants: 0,
          memberships: 0,
        });
        expect(profiles!.n).toBe(0);
      } finally {
        await dropFailTriggers();
      }

      const retry = await signUp(email, metadata);

      expect(retry.error).toBeNull();
      const after = await countRows(email, companyName);
      expect(after).toMatchObject({ users: 1, tenants: 1, memberships: 1 });
    },
  );

  it("AUTH-FL-01-AC-12: the injected trigger fails only the marked user (control: an unmarked sign-up succeeds while triggers are installed)", async () => {
    const { metadata } = validMetadata();
    await installFailTriggers();

    try {
      const { error } = await signUp(uniqueEmail("control"), metadata);

      expect(error).toBeNull();
    } finally {
      await dropFailTriggers();
    }
  });

  it("AUTH-FL-01-AC-12: no temporary trigger or function remains after teardown", async () => {
    await installFailTriggers();
    await dropFailTriggers();

    const triggers = await leftoverTestTriggers();
    const [fn] = await adminSql()<{ n: number }[]>`
      select count(*)::int as n from pg_proc where proname = 'zz_test_fail_at'`;

    expect(triggers).toEqual([]);
    expect(fn!.n).toBe(0);
  });
});
