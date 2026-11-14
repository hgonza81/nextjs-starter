import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { adminAuthClient } from "../e2e/helpers/auth-users";
import { adminSql, closeAdmin } from "../utils/admin";
import { randomSuffix, uniqueEmail } from "../utils/ids";

/**
 * AUTH-T-25: sign-up integration A (server validation, limits, stored data).
 * Requirements: AUTH-FR-02, AUTH-FR-09, AUTH-FR-10.
 * Criteria: AUTH-FL-01-AC-8, AC-11, AC-15, AC-16 (storage half), AC-17,
 * AC-18 (server half).
 *
 * The `signUp` Server Action is called directly, so the client checks are
 * bypassed. `next/headers` is replaced by an in-memory cookie jar and
 * `@/lib/env` by the real local anon key (same approach as
 * auth-foundation.test.ts). Success redirects, so it is asserted as a thrown
 * NEXT_REDIRECT to /dashboard. Every user and tenant created is removed in
 * `afterEach`.
 */

vi.mock("@/lib/env", async () => {
  const { resolveLocalSupabase: resolve } =
    await import("../e2e/helpers/local-supabase");
  const { url, anonKey } = resolve();
  return {
    publicEnv: {
      NEXT_PUBLIC_SUPABASE_URL: url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    },
  };
});

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value);
    },
  }),
}));

import { authCopy, signUp } from "@/modules/auth";
import { createActionSupabaseClient } from "@/lib/supabase/server";

const { errors } = authCopy.signUp;

type Input = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  companyName: string;
};

const createdEmails: string[] = [];
const createdCompanies: string[] = [];

function validInput(overrides: Partial<Input> = {}): Input {
  const suffix = randomSuffix(6);
  const email = uniqueEmail("signup");
  const companyName = `Company ${suffix}`;
  const password = `Pw-${randomSuffix(5)}`;
  const input: Input = {
    firstName: "Ana",
    lastName: `Perez ${suffix}`,
    email,
    password,
    confirmPassword: password,
    companyName,
    ...overrides,
  };
  // Track the final values, so cleanup also covers rejected and accepted ones.
  createdEmails.push(input.email.trim().toLowerCase());
  createdCompanies.push(input.companyName.trim());
  return input;
}

/** Runs a successful sign-up: the action redirects, which is thrown. */
async function expectRedirectToDashboard(input: Input): Promise<void> {
  const outcome = await signUp(input).then(
    (result) => ({ result }),
    (thrown: unknown) => ({ thrown }),
  );
  if ("result" in outcome) {
    throw new Error(
      `Expected a redirect, got ${JSON.stringify(outcome.result)}`,
    );
  }
  const digest = (outcome.thrown as { digest?: string }).digest ?? "";
  expect(digest).toMatch(/^NEXT_REDIRECT;[a-z]+;\/dashboard;/);
}

async function countRows(input: Input) {
  const sql = adminSql();
  const email = input.email.trim().toLowerCase();
  const company = input.companyName.trim();
  const [users] = await sql<{ n: number }[]>`
    select count(*)::int as n from auth.users where email = ${email}`;
  const [tenants] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.tenants where name = ${company}`;
  return { users: users?.n ?? -1, tenants: tenants?.n ?? -1 };
}

async function storedRows(input: Input) {
  const sql = adminSql();
  const email = input.email.trim().toLowerCase();
  const [user] = await sql<{ id: string }[]>`
    select id from auth.users where email = ${email}`;
  const id = user?.id ?? "";
  const [profile] = await sql<{ first_name: string; last_name: string }[]>`
    select first_name, last_name from public.profiles where id = ${id}`;
  const tenants = await sql<{ id: string; name: string; created_by: string }[]>`
    select id, name, created_by from public.tenants where created_by = ${id}`;
  const memberships = await sql<{ tenant_id: string; user_id: string }[]>`
    select tenant_id, user_id from public.memberships where user_id = ${id}`;
  return { id, profile, tenants, memberships };
}

async function expectRejected(input: Input, field: string, message?: string) {
  const result = await signUp(input);

  expect(result).toMatchObject({
    ok: false,
    error: { type: "validation", fieldErrors: { [field]: expect.any(Array) } },
  });
  if (message !== undefined && !result.ok) {
    expect(result.error.fieldErrors?.[field]).toEqual([message]);
  }
  await expect(countRows(input)).resolves.toEqual({ users: 0, tenants: 0 });
}

beforeEach(() => {
  jar.clear();
});

afterEach(async () => {
  const sql = adminSql();
  const emails = createdEmails.splice(0);
  const companies = createdCompanies.splice(0);
  const users = await sql<{ id: string }[]>`
    select id from auth.users where email = any(${emails})`;
  for (const { id } of users) {
    const { error } = await adminAuthClient().auth.admin.deleteUser(id);
    if (error && error.status !== 404) {
      throw new Error(`cleanup failed: ${error.message}`);
    }
  }
  // Tenants outlive their creator (created_by is set null): delete them too.
  await sql`delete from public.tenants where name = any(${companies})`;
});

afterAll(closeAdmin);

describe("server rejects what the client would block (AUTH-FL-01-AC-8)", () => {
  it.each([
    ["not an email", { email: "not-an-email" }, "email"],
    ["email without a domain", { email: "ana@" }, "email"],
    ["empty email", { email: "" }, "email"],
    [
      "confirmation that differs",
      { confirmPassword: "Different-1" },
      "confirmPassword",
    ],
    ["empty confirmation", { confirmPassword: "" }, "confirmPassword"],
    [
      "password of 7 characters",
      { password: "1234567", confirmPassword: "1234567" },
      "password",
    ],
    ["empty password", { password: "", confirmPassword: "" }, "password"],
    ["empty first name", { firstName: "" }, "firstName"],
    ["empty last name", { lastName: "" }, "lastName"],
    ["empty company name", { companyName: "" }, "companyName"],
    ["company name of 1 character", { companyName: "A" }, "companyName"],
  ] satisfies [string, Partial<Input>, string][])(
    "AUTH-FL-01-AC-8: %s gives a validation error on the field and creates nothing",
    async (_label, overrides, field) => {
      await expectRejected(validInput(overrides), field);
    },
  );

  it("AUTH-FL-01-AC-8: a missing field and a non-string value give a validation error and create nothing", async () => {
    const input = validInput();
    const withoutFirstName: Partial<Input> = { ...input };
    delete withoutFirstName.firstName;

    const missing = await signUp(withoutFirstName);
    const wrongType = await signUp({ ...input, lastName: 42 });

    expect(missing).toMatchObject({
      ok: false,
      error: {
        type: "validation",
        fieldErrors: { firstName: [errors.firstNameRequired] },
      },
    });
    expect(wrongType).toMatchObject({
      ok: false,
      error: {
        type: "validation",
        fieldErrors: { lastName: [errors.lastNameRequired] },
      },
    });
    await expect(countRows(input)).resolves.toEqual({ users: 0, tenants: 0 });
  });

  it("AUTH-FL-01-AC-8: a mismatched confirmation reports the mismatch copy on the confirmation field", async () => {
    await expectRejected(
      validInput({ confirmPassword: "Different-1" }),
      "confirmPassword",
      errors.confirmPasswordMismatch,
    );
  });
});

describe("whitespace-only values count as empty (AUTH-FL-01-AC-15)", () => {
  it.each([
    ["first name", "firstName", errors.firstNameRequired],
    ["last name", "lastName", errors.lastNameRequired],
    ["company name", "companyName", errors.companyNameRequired],
  ] as const)(
    "AUTH-FL-01-AC-15: a whitespace-only %s gets the same error as an empty one and creates nothing",
    async (_label, field, message) => {
      const spaces = await signUp(validInput({ [field]: "   " }));
      const empty = await signUp(validInput({ [field]: "" }));

      expect(spaces).toMatchObject({
        ok: false,
        error: { type: "validation", fieldErrors: { [field]: [message] } },
      });
      expect(spaces).toEqual(empty);
    },
  );

  it("AUTH-FL-01-AC-15: whitespace-only values create no user and no tenant", async () => {
    const input = validInput({
      firstName: "  \t ",
      lastName: " ",
      companyName: "     ",
    });

    const result = await signUp(input);

    expect(result.ok).toBe(false);
    await expect(
      adminSql()`select count(*)::int as n from auth.users where email = ${input.email}`,
    ).resolves.toEqual([{ n: 0 }]);
  });
});

describe("upper limits (AUTH-FL-01-AC-18, server half)", () => {
  const long = (length: number, char = "a") => char.repeat(length);

  it.each([
    [
      "first name of 101 characters",
      { firstName: long(101) },
      "firstName",
      errors.firstNameTooLong,
    ],
    [
      "last name of 101 characters",
      { lastName: long(101) },
      "lastName",
      errors.lastNameTooLong,
    ],
    [
      "company name of 101 characters",
      { companyName: long(101) },
      "companyName",
      errors.companyNameLength,
    ],
    [
      "first name of 101 emoji",
      { firstName: long(101, "😀") },
      "firstName",
      errors.firstNameTooLong,
    ],
    [
      "password of 19 characters",
      { password: long(19), confirmPassword: long(19) },
      "password",
      errors.passwordTooLong,
    ],
    [
      "password of 19 emoji",
      { password: long(19, "😀"), confirmPassword: long(19, "😀") },
      "password",
      errors.passwordTooLong,
    ],
  ] satisfies [string, Partial<Input>, string, string][])(
    "AUTH-FL-01-AC-18: %s is rejected with a field error and creates nothing",
    async (_label, overrides, field, message) => {
      await expectRejected(validInput(overrides), field, message);
    },
  );

  it("AUTH-FL-01-AC-18: an email of 255 characters is rejected with a field error and creates nothing", async () => {
    // 64-character local part, then labels of at most 63 characters.
    const email = `${long(64)}@${long(63)}.${long(63)}.${long(58)}.com`;
    expect(email).toHaveLength(255);

    await expectRejected(
      validInput({ email }),
      "email",
      authCopy.shared.emailTooLong,
    );
  });

  it("AUTH-FL-01-AC-18: an email of 254 characters is accepted", async () => {
    const email = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}.com`;
    expect(email).toHaveLength(254);
    const input = validInput({ email });

    await expectRedirectToDashboard(input);

    expect((await storedRows(input)).id).not.toBe("");
  });

  it.each([
    ["first name of 100 characters", { firstName: "a".repeat(100) }],
    ["last name of 100 characters", { lastName: "b".repeat(100) }],
    ["company name of 100 characters", { companyName: "c".repeat(98) + "xx" }],
    ["company name of 2 characters", { companyName: "Zq" }],
    ["first name of 100 emoji", { firstName: "😀".repeat(100) }],
    [
      "password of 18 characters",
      { password: "p".repeat(18), confirmPassword: "p".repeat(18) },
    ],
    [
      "password of 8 characters",
      { password: "12345678", confirmPassword: "12345678" },
    ],
    [
      "password of 18 emoji",
      { password: "😀".repeat(18), confirmPassword: "😀".repeat(18) },
    ],
  ] satisfies [string, Partial<Input>][])(
    "AUTH-FL-01-AC-18: %s is accepted and the account is created",
    async (_label, overrides) => {
      // A unique suffix keeps the company findable for assertions and cleanup.
      const input = validInput(overrides);

      await expectRedirectToDashboard(input);

      const stored = await storedRows(input);
      expect(stored.id).not.toBe("");
      expect(stored.tenants).toHaveLength(1);
    },
  );

  it("AUTH-FL-01-AC-18: an 18-emoji password is stored unchanged and signs in", async () => {
    const password = "😀".repeat(18);
    const input = validInput({ password, confirmPassword: password });
    await expectRedirectToDashboard(input);
    jar.clear();

    const supabase = await createActionSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password,
    });

    expect(error).toBeNull();
  });

  it("AUTH-FL-01-AC-18: a password with leading and trailing spaces is not trimmed", async () => {
    const password = "  secret1  ";
    const input = validInput({ password, confirmPassword: password });
    await expectRedirectToDashboard(input);
    jar.clear();
    const supabase = await createActionSupabaseClient();

    const exact = await supabase.auth.signInWithPassword({
      email: input.email,
      password,
    });
    await supabase.auth.signOut();
    const trimmed = await supabase.auth.signInWithPassword({
      email: input.email,
      password: password.trim(),
    });

    expect(exact.error).toBeNull();
    expect(trimmed.error).not.toBeNull();
  });
});

describe("stored data (AUTH-FL-01-AC-16, AC-17, AC-11, AUTH-FR-10)", () => {
  it.each([
    ["a script tag", "<script>alert(1)</script>"],
    ["an SQL-looking string", "Robert'); DROP TABLE"],
  ])(
    "AUTH-FL-01-AC-16: %s in the names is stored verbatim",
    async (_label, hostile) => {
      const input = validInput({ firstName: hostile, lastName: hostile });

      await expectRedirectToDashboard(input);

      const stored = await storedRows(input);
      expect(stored.profile).toEqual({
        first_name: hostile,
        last_name: hostile,
      });
    },
  );

  it("AUTH-FL-01-AC-16: hostile text in the company name is stored verbatim and the tables still exist", async () => {
    const company = `<script>alert(1)</script> ${randomSuffix(3)}`;
    const input = validInput({ companyName: "Robert'); DROP TABLE" });
    const second = validInput({ companyName: company });

    await expectRedirectToDashboard(input);
    jar.clear();
    await expectRedirectToDashboard(second);

    expect((await storedRows(input)).tenants[0]?.name).toBe(
      "Robert'); DROP TABLE",
    );
    expect((await storedRows(second)).tenants[0]?.name).toBe(company);
    await expect(
      adminSql()`select to_regclass('public.profiles')::text as t`,
    ).resolves.toEqual([{ t: "profiles" }]);
  });

  it("AUTH-FL-01-AC-17: tenant created_by, membership user_id and tenant name match the new user and company", async () => {
    const input = validInput();

    await expectRedirectToDashboard(input);

    const stored = await storedRows(input);
    expect(stored.tenants).toHaveLength(1);
    expect(stored.tenants[0]).toMatchObject({
      created_by: stored.id,
      name: input.companyName,
    });
    expect(stored.memberships).toEqual([
      { tenant_id: stored.tenants[0]?.id, user_id: stored.id },
    ]);
  });

  it("AUTH-FL-01-AC-17: surrounding spaces are trimmed from names and company before storage", async () => {
    const input = validInput();
    const padded = {
      ...input,
      firstName: `  ${input.firstName}  `,
      lastName: ` ${input.lastName} `,
      companyName: `  ${input.companyName}  `,
    };

    await expectRedirectToDashboard(padded);

    const stored = await storedRows(input);
    expect(stored.profile).toEqual({
      first_name: input.firstName,
      last_name: input.lastName,
    });
    expect(stored.tenants[0]?.name).toBe(input.companyName);
  });

  it("AUTH-FL-01-AC-11: the profile stores first and last name and has no email column; the email is only in Auth", async () => {
    const input = validInput();
    await expectRedirectToDashboard(input);
    const sql = adminSql();

    const columns = await sql<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'`;
    const stored = await storedRows(input);

    const names = columns.map((column) => column.column_name);
    expect(names).toEqual(expect.arrayContaining(["first_name", "last_name"]));
    expect(names.filter((name) => name.includes("email"))).toEqual([]);
    expect(stored.profile).toEqual({
      first_name: input.firstName,
      last_name: input.lastName,
    });
    const [authUser] = await sql<{ email: string }[]>`
      select email from auth.users where id = ${stored.id}`;
    expect(authUser?.email).toBe(input.email);
  });

  it("AUTH-FR-09: no app code path changes the authentication email", () => {
    const offenders: string[] = [];
    const walk = (directory: string): void => {
      for (const entry of readdirSync(directory)) {
        const path = join(directory, entry);
        if (statSync(path).isDirectory()) {
          walk(path);
        } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
          const source = readFileSync(path, "utf8");
          if (/\.updateUser\(|updateUserById\(|email_change/.test(source)) {
            offenders.push(path);
          }
        }
      }
    };

    walk(join(process.cwd(), "src"));

    expect(offenders).toEqual([]);
  });
});
