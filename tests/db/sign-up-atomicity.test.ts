import { createClient } from "@supabase/supabase-js";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  adminAuthClient,
  createAuthTestUser,
  type AuthTestUser,
} from "../e2e/helpers/auth-users";
import { resolveLocalSupabase } from "../e2e/helpers/local-supabase";
import { listMessages } from "../e2e/helpers/mail-catcher";
import { adminSql, closeAdmin } from "../utils/admin";
import { randomSuffix, uniqueEmail } from "../utils/ids";
import { stubAuthOutage } from "../utils/session-jar";

/**
 * AUTH-T-26: sign-up integration B (atomicity, duplicates, concurrency, direct
 * Auth, no mail), all against real GoTrue.
 * Requirements: AUTH-FR-03, AUTH-FR-04, AUTH-FR-11.
 * Criteria: AUTH-FL-01-AC-7, AC-9 (server half, no session on failure),
 * AC-10 (server half), AC-12, AC-13, AC-14, AC-19, AC-22 and AUTH-FL-07-AC-6
 * (end to end through the action).
 *
 * The `signUp` Server Action is called directly. `next/headers` is an
 * in-memory cookie jar plus a controllable request header, `@/lib/env` carries
 * the real local anon key and `@/lib/env.server` turns FAULT_INJECTION_ENABLED
 * on (the seam still needs the `x-fault` header). Per-step failures use the
 * test-installed `zz_test_` triggers of docs/architecture.md "Test mechanisms
 * (epic 003)" (a); because the action sends only the three metadata keys, the
 * trigger keys on a marker at the start of the submitted last name instead of
 * `__fail_at`. Triggers are dropped in `finally` and in `afterAll`; every user
 * and tenant created is removed in `afterEach`. The file runs serially.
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

vi.mock("@/lib/env.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env.server")>();
  return {
    ...actual,
    serverEnv: { ...actual.serverEnv, FAULT_INJECTION_ENABLED: true },
  };
});

const jar = vi.hoisted(() => new Map<string, string>());
const requestFault = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value);
    },
  }),
  headers: async () => ({
    get: (name: string) => (name === "x-fault" ? requestFault.value : null),
  }),
}));

import { authCopy, signUp } from "@/modules/auth";
import { AUTH_FAULTS } from "@/lib/fault-injection";

const { errors } = authCopy.signUp;

type Input = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  companyName: string;
};

type Outcome =
  | { kind: "redirect"; digest: string }
  | { kind: "result"; result: Awaited<ReturnType<typeof signUp>> };

const createdEmails: string[] = [];
const createdCompanies: string[] = [];
const factoryUsers: AuthTestUser[] = [];

function validInput(overrides: Partial<Input> = {}): Input {
  const suffix = randomSuffix(6);
  const password = `Pw-${randomSuffix(5)}`;
  const input: Input = {
    firstName: "Ana",
    lastName: `Perez ${suffix}`,
    email: uniqueEmail("atomic"),
    password,
    confirmPassword: password,
    companyName: `Company ${suffix}`,
    ...overrides,
  };
  createdEmails.push(input.email.trim().toLowerCase());
  createdCompanies.push(input.companyName.trim());
  return input;
}

/** Runs the action; a successful sign-up redirects, which is thrown. */
async function run(input: Input): Promise<Outcome> {
  try {
    return { kind: "result", result: await signUp(input) };
  } catch (thrown) {
    const digest = (thrown as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return { kind: "redirect", digest };
    throw thrown;
  }
}

function expectRedirectToDashboard(outcome: Outcome): void {
  expect(outcome.kind).toBe("redirect");
  if (outcome.kind === "redirect") {
    expect(outcome.digest).toMatch(/^NEXT_REDIRECT;[a-z]+;\/dashboard;/);
  }
}

/**
 * The client may write a PKCE code-verifier cookie or empty (clearing)
 * cookies, but never a session (`sb-...-auth-token`, possibly chunked).
 */
function expectNoSessionCookie(): void {
  const session = [...jar].filter(
    ([name, value]) => /auth-token(\.\d+)?$/.test(name) && value !== "",
  );
  expect(session).toEqual([]);
}

function expectEmailExists(outcome: Outcome): void {
  expect(outcome).toMatchObject({
    kind: "result",
    result: {
      ok: false,
      error: {
        type: "validation",
        fieldErrors: { email: [errors.emailAlreadyRegistered] },
      },
    },
  });
}

function expectGenericServerFailure(outcome: Outcome, secrets: string[]): void {
  expect(outcome.kind).toBe("result");
  if (outcome.kind !== "result" || outcome.result.ok) {
    throw new Error(
      `Expected a failure result, got ${JSON.stringify(outcome)}`,
    );
  }
  const { error } = outcome.result;
  expect(error.type).toBe("unexpected");
  expect(error).toHaveProperty("ref");
  const text = JSON.stringify(error);
  for (const secret of ["zz_test", "injected", "Database error", ...secrets]) {
    expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
  }
}

async function counts(email: string, companyNames: string[], marker?: string) {
  const sql = adminSql();
  const normalized = email.trim().toLowerCase();
  const [users] = await sql<{ n: number }[]>`
    select count(*)::int as n from auth.users where email = ${normalized}`;
  const [tenants] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.tenants
    where name = any(${companyNames})`;
  const [memberships] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.memberships m
    join public.tenants t on t.id = m.tenant_id
    where t.name = any(${companyNames})`;
  const [profiles] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.profiles
    where last_name like ${`${marker ?? randomSuffix(8)}%`}`;
  return {
    users: users!.n,
    profiles: profiles!.n,
    tenants: tenants!.n,
    memberships: memberships!.n,
  };
}

// Per-step failure triggers (mechanism a, keyed on the submitted last name).

const STEPS = [
  { step: "auth_users", table: "auth.users", userIdColumn: "id" },
  { step: "profiles", table: "public.profiles", userIdColumn: "id" },
  { step: "tenants", table: "public.tenants", userIdColumn: "created_by" },
  { step: "memberships", table: "public.memberships", userIdColumn: "user_id" },
] as const;
type Step = (typeof STEPS)[number]["step"];

const FAIL_FN = "public.zz_test_signup_fail";

async function installFailTriggers(): Promise<void> {
  const admin = adminSql();
  await admin.unsafe(`
    create or replace function ${FAIL_FN}() returns trigger
    language plpgsql as $f$
    declare
      last_name text;
    begin
      if tg_argv[0] = 'auth_users' then
        last_name := new.raw_user_meta_data ->> 'last_name';
      else
        select raw_user_meta_data ->> 'last_name' into last_name
        from auth.users where id = (to_jsonb(new) ->> tg_argv[1])::uuid;
      end if;
      if last_name like 'zz_fail_' || tg_argv[0] || '_%' then
        raise exception 'zz_test injected failure at %', tg_argv[0];
      end if;
      return new;
    end;
    $f$`);
  for (const { step, table, userIdColumn } of STEPS) {
    await admin.unsafe(
      `create trigger zz_test_signup_fail_${step} before insert on ${table}
       for each row execute function ${FAIL_FN}('${step}', '${userIdColumn}')`,
    );
  }
}

async function dropFailTriggers(): Promise<void> {
  const admin = adminSql();
  for (const { step, table } of STEPS) {
    await admin.unsafe(
      `drop trigger if exists zz_test_signup_fail_${step} on ${table}`,
    );
  }
  await admin.unsafe(`drop function if exists ${FAIL_FN}()`);
}

async function leftoverTestTriggers() {
  return adminSql()<{ tgname: string }[]>`
    select tgname from pg_trigger where tgname like 'zz\\_test\\_%' escape '\\'
      and not tgisinternal`;
}

beforeAll(async () => {
  await dropFailTriggers(); // a crashed earlier run must not leak into this one
});

beforeEach(() => {
  jar.clear();
  requestFault.value = null;
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await dropFailTriggers();
  // Factory users first: `dispose` must read their tenants before the user is
  // gone (a user deleted by email below would orphan the tenant).
  for (const user of factoryUsers.splice(0)) await user.dispose();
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

afterAll(async () => {
  await dropFailTriggers();
  await closeAdmin();
});

describe("duplicate email (AUTH-FL-01-AC-7, AC-13)", () => {
  it("AUTH-FL-01-AC-7: an already registered email gives the email-exists field error and creates nothing", async () => {
    const existing = await createAuthTestUser();
    factoryUsers.push(existing);
    const input = validInput({ email: existing.email });

    const outcome = await run(input);

    expectEmailExists(outcome);
    await expect(
      counts(existing.email, [input.companyName]),
    ).resolves.toMatchObject({ users: 1, tenants: 0, memberships: 0 });
    expectNoSessionCookie(); // AC-9 server half
  });

  it("AUTH-FL-01-AC-7: the existing account keeps its own tenant and membership untouched", async () => {
    const existing = await createAuthTestUser();
    factoryUsers.push(existing);

    await run(validInput({ email: existing.email }));

    const sql = adminSql();
    const tenants = await sql`
      select name from public.tenants where created_by = ${existing.id}`;
    const memberships = await sql`
      select 1 from public.memberships where user_id = ${existing.id}`;
    expect(tenants).toEqual([{ name: existing.companyName }]);
    expect(memberships).toHaveLength(1);
  });

  it.each([
    ["upper case", (email: string) => email.toUpperCase()],
    ["surrounding spaces", (email: string) => `  ${email}  `],
    [
      "upper case and surrounding spaces",
      (email: string) => ` ${email.toUpperCase()}\t`,
    ],
  ])(
    "AUTH-FL-01-AC-13: a variant of a registered email (%s) is a duplicate and creates nothing",
    async (_label, vary) => {
      const existing = await createAuthTestUser();
      factoryUsers.push(existing);
      const input = validInput({ email: vary(existing.email) });

      const outcome = await run(input);

      expectEmailExists(outcome);
      await expect(
        counts(existing.email, [input.companyName]),
      ).resolves.toMatchObject({ users: 1, tenants: 0, memberships: 0 });
    },
  );

  it("AUTH-FL-01-AC-13: an account created with a mixed-case padded email is found by its lower-case form", async () => {
    const base = uniqueEmail("case");
    const first = validInput({ email: `  ${base.toUpperCase()} ` });
    expectRedirectToDashboard(await run(first));
    const second = validInput({ email: base });

    const outcome = await run(second);

    expectEmailExists(outcome);
    await expect(
      counts(base, [first.companyName, second.companyName]),
    ).resolves.toMatchObject({ users: 1, tenants: 1, memberships: 1 });
  });
});

describe("replayed submit (AUTH-FL-01-AC-10, server half)", () => {
  it("AUTH-FL-01-AC-10: submitting the same data twice in a row yields one account", async () => {
    const input = validInput();

    const first = await run(input);
    const replay = await run(input);

    expectRedirectToDashboard(first);
    expectEmailExists(replay);
    await expect(
      counts(input.email, [input.companyName]),
    ).resolves.toMatchObject({ users: 1, tenants: 1, memberships: 1 });
  });
});

describe("concurrent sign-ups of the same new email (AUTH-FL-01-AC-14)", () => {
  // Spec reading of AC-14: exactly one user, tenant and membership exist; the
  // other request gets the email-exists or the generic form-level error; a
  // retry afterwards gets email-exists.
  const ROUNDS = 6;

  it.each(Array.from({ length: ROUNDS }, (_, index) => [index + 1]))(
    "AUTH-FL-01-AC-14: race %i of two simultaneous sign-ups leaves one user, one tenant and one membership",
    async () => {
      const email = uniqueEmail("race");
      const a = validInput({ email });
      const b = validInput({ email });

      const outcomes = await Promise.all([run(a), run(b)]);

      const winners = outcomes.filter((o) => o.kind === "redirect");
      const losers = outcomes.filter((o) => o.kind === "result");
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      const [loser] = losers;
      const loserIsEmailExists =
        loser!.kind === "result" &&
        !loser!.result.ok &&
        loser!.result.error.type === "validation";
      if (loserIsEmailExists) {
        expectEmailExists(loser!);
      } else {
        expectGenericServerFailure(loser!, [
          email,
          a.companyName,
          b.companyName,
        ]);
      }
      await expect(
        counts(email, [a.companyName, b.companyName]),
      ).resolves.toMatchObject({ users: 1, tenants: 1, memberships: 1 });

      // A retry afterwards always gets the email-exists error.
      expectEmailExists(await run(validInput({ email })));
    },
  );
});

describe("failure at each step leaves nothing behind (AUTH-FL-01-AC-12, AUTH-FL-07-AC-6)", () => {
  it.each(STEPS.map((s) => [s.step] as [Step]))(
    "AUTH-FL-01-AC-12: a failure at the %s insert gives the generic error, leaves no rows, and a second submit succeeds once the fault is removed",
    async (step) => {
      const marker = `zz_fail_${step}_${randomSuffix(4)}`;
      const failing = validInput({ lastName: marker });
      await installFailTriggers();

      try {
        const outcome = await run(failing);

        expectGenericServerFailure(outcome, [
          failing.email,
          failing.companyName,
          marker,
        ]);
        await expect(
          counts(failing.email, [failing.companyName], marker),
        ).resolves.toEqual({
          users: 0,
          profiles: 0,
          tenants: 0,
          memberships: 0,
        });
        expectNoSessionCookie();
      } finally {
        await dropFailTriggers();
      }

      const retry = validInput({
        email: failing.email,
        companyName: failing.companyName,
      });
      expectRedirectToDashboard(await run(retry));
      await expect(
        counts(failing.email, [failing.companyName]),
      ).resolves.toMatchObject({ users: 1, tenants: 1, memberships: 1 });
    },
  );

  it("AUTH-FL-01-AC-12: the application fault seam gives the generic error, creates nothing, and the same data succeeds without the header", async () => {
    const input = validInput();
    requestFault.value = AUTH_FAULTS.signUp;

    const outcome = await run(input);

    expectGenericServerFailure(outcome, [input.email, input.companyName]);
    await expect(
      counts(input.email, [input.companyName]),
    ).resolves.toMatchObject({ users: 0, tenants: 0, memberships: 0 });

    requestFault.value = null;
    expectRedirectToDashboard(await run(input));
    await expect(
      counts(input.email, [input.companyName]),
    ).resolves.toMatchObject({ users: 1, tenants: 1, memberships: 1 });
  });
});

describe("Auth outage on submit (AUTH-FL-03-AC-6, AUTH-FL-05-AC-5, G2)", () => {
  it("AUTH-FL-03-AC-6: a transport-level failure of the Auth call gives the generic error with a ref, creates nothing and sets no session", async () => {
    const input = validInput();
    stubAuthOutage();

    const outcome = await run(input);

    expectGenericServerFailure(outcome, [input.email, input.companyName]);
    await expect(counts(input.email, [input.companyName])).resolves.toEqual({
      users: 0,
      profiles: 0,
      tenants: 0,
      memberships: 0,
    });
    expectNoSessionCookie();
  });
});

describe("direct call to the public GoTrue sign-up endpoint (AUTH-FL-01-AC-19)", () => {
  const VALID_PASSWORD = "Pw-direct-1";

  type Body = { password: string; data?: Record<string, unknown> };
  const meta = (company: string, overrides: Record<string, unknown> = {}) => ({
    first_name: "Ana",
    last_name: "Direct",
    company_name: company,
    ...overrides,
  });
  const withoutKey = (company: string, key: string) =>
    Object.fromEntries(
      Object.entries(meta(company)).filter(([name]) => name !== key),
    );

  // Each case receives a unique company marker, so "nothing was stored or
  // echoed" can be asserted on a value only this test submitted.
  const CASES: [string, (company: string) => Body][] = [
    ["no metadata", () => ({ password: VALID_PASSWORD })],
    ["empty metadata", () => ({ password: VALID_PASSWORD, data: {} })],
    [
      "missing first name",
      (c) => ({ password: VALID_PASSWORD, data: withoutKey(c, "first_name") }),
    ],
    [
      "missing last name",
      (c) => ({ password: VALID_PASSWORD, data: withoutKey(c, "last_name") }),
    ],
    [
      "missing company name",
      (c) => ({
        password: VALID_PASSWORD,
        data: withoutKey(c, "company_name"),
      }),
    ],
    [
      "empty first name",
      (c) => ({ password: VALID_PASSWORD, data: meta(c, { first_name: "" }) }),
    ],
    [
      "whitespace-only company name",
      (c) => ({
        password: VALID_PASSWORD,
        data: meta(c, { company_name: "   " }),
      }),
    ],
    [
      "over-length first name (101)",
      (c) => ({
        password: VALID_PASSWORD,
        data: meta(c, { first_name: "a".repeat(101) }),
      }),
    ],
    [
      "over-length last name (101)",
      (c) => ({
        password: VALID_PASSWORD,
        data: meta(c, { last_name: "b".repeat(101) }),
      }),
    ],
    [
      "over-length company name (101)",
      (c) => ({
        password: VALID_PASSWORD,
        data: meta(`${c}${"x".repeat(101)}`),
      }),
    ],
    [
      "password of 7 characters",
      (c) => ({ password: "Pw-1234", data: meta(c) }),
    ],
  ];

  it.each(CASES)(
    "AUTH-FL-01-AC-19: rejects %s, leaves no user, tenant or membership, and echoes no submitted value",
    async (_label, build) => {
      const { url, anonKey } = resolveLocalSupabase();
      const email = uniqueEmail("direct");
      const company = `Secret ${randomSuffix(6)}`;
      const body = build(company);
      createdEmails.push(email);
      createdCompanies.push(company, `${company}${"x".repeat(101)}`);

      const response = await fetch(`${url}/auth/v1/signup`, {
        method: "POST",
        headers: { apikey: anonKey, "content-type": "application/json" },
        body: JSON.stringify({
          email,
          password: body.password,
          ...(body.data === undefined ? {} : { data: body.data }),
        }),
      });

      const text = await response.text();
      expect(response.ok).toBe(false);
      expect(text).not.toContain(company);
      expect(text).not.toContain(email);
      await expect(
        counts(email, [company, `${company}${"x".repeat(101)}`]),
      ).resolves.toMatchObject({ users: 0, tenants: 0, memberships: 0 });
    },
  );
});

describe("no email is sent (AUTH-FL-01-AC-22)", () => {
  it("AUTH-FL-01-AC-22: sign-up and a later login send no message to the new address, while the catcher does receive mail", async () => {
    const input = validInput();
    expectRedirectToDashboard(await run(input));
    const { url, anonKey } = resolveLocalSupabase();
    const client = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const login = await client.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    expect(login.error).toBeNull();

    // Positive control: a recovery mail for another user proves the catcher
    // works and gives GoTrue time to deliver anything it would have sent.
    const control = await createAuthTestUser();
    factoryUsers.push(control);
    const recovery = await client.auth.resetPasswordForEmail(control.email);
    expect(recovery.error).toBeNull();
    await expect
      .poll(async () => (await listMessages({ to: control.email })).length)
      .toBeGreaterThan(0);

    await expect(listMessages({ to: input.email })).resolves.toEqual([]);
  });
});

describe("test hygiene", () => {
  it("leaves no zz_test_ trigger installed once a test has finished", async () => {
    await installFailTriggers();
    await dropFailTriggers();

    await expect(leftoverTestTriggers()).resolves.toEqual([]);
  });
});
