import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  createAuthTestUser,
  type AuthTestUser,
} from "../e2e/helpers/auth-users";
import { adminSql, closeAdmin } from "../utils/admin";
import { randomSuffix, uniqueEmail } from "../utils/ids";

/**
 * AUTH-T-29 (integration half): login against real GoTrue.
 * Requirement: AUTH-FR-05, AUTH-NFR-03.
 * Criteria: AUTH-FL-02-AC-1, AC-2, AC-3, AC-4 (server half), AC-5, AC-7, AC-8
 * (logic part).
 *
 * The `login` Server Action is called directly. `next/headers` is an
 * in-memory cookie jar plus a controllable `x-fault` header, `@/lib/env`
 * carries the real local anon key and `@/lib/env.server` turns
 * FAULT_INJECTION_ENABLED on. Users come from the per-test factory and are
 * disposed in `afterEach`.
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

import { authCopy, login } from "@/modules/auth";
import { AUTH_FAULTS } from "@/lib/fault-injection";

type Outcome =
  | { kind: "redirect"; digest: string }
  | { kind: "result"; result: Awaited<ReturnType<typeof login>> };

const users: AuthTestUser[] = [];

async function newUser(
  overrides: Parameters<typeof createAuthTestUser>[0] = {},
) {
  const user = await createAuthTestUser(overrides);
  users.push(user);
  return user;
}

async function run(input: {
  email: string;
  password: string;
}): Promise<Outcome> {
  return login(input).then(
    (result): Outcome => ({ kind: "result", result }),
    (thrown: unknown): Outcome => ({
      kind: "redirect",
      digest: (thrown as { digest?: string }).digest ?? "",
    }),
  );
}

function expectRedirectToDashboard(outcome: Outcome): void {
  expect(outcome.kind).toBe("redirect");
  if (outcome.kind === "redirect") {
    expect(outcome.digest).toMatch(/^NEXT_REDIRECT;[a-z]+;\/dashboard;/);
  }
}

function failureOf(outcome: Outcome) {
  if (outcome.kind !== "result" || outcome.result.ok) {
    throw new Error(`Expected a failure, got ${JSON.stringify(outcome)}`);
  }
  return outcome.result.error;
}

function hasSessionCookie(): boolean {
  return [...jar.keys()].some((name) => name.startsWith("sb-"));
}

async function sessionCount(userId: string): Promise<number> {
  const [row] = await adminSql()<{ n: number }[]>`
    select count(*)::int as n from auth.sessions where user_id = ${userId}`;
  return row?.n ?? -1;
}

beforeEach(() => {
  jar.clear();
  requestFault.value = null;
});

afterEach(async () => {
  for (const user of users.splice(0)) await user.dispose();
});

afterAll(closeAdmin);

describe("successful login (AUTH-FL-02-AC-1, AC-7)", () => {
  it("AUTH-FL-02-AC-1: valid credentials set the session cookies and redirect to /dashboard", async () => {
    const user = await newUser();

    const outcome = await run({ email: user.email, password: user.password });

    expectRedirectToDashboard(outcome);
    expect(hasSessionCookie()).toBe(true);
    await expect(sessionCount(user.id)).resolves.toBe(1);
  });

  it("AUTH-FL-02-AC-7: the email with surrounding spaces and upper case logs in", async () => {
    const user = await newUser({ email: uniqueEmail("ana") });

    const outcome = await run({
      email: `  ${user.email.toUpperCase()} `,
      password: user.password,
    });

    expectRedirectToDashboard(outcome);
    expect(hasSessionCookie()).toBe(true);
  });

  it("AUTH-FL-02-AC-1: a password with surrounding spaces is sent unchanged, so it works only exactly as stored", async () => {
    const spaced = ` Pw-${randomSuffix(4)} x `;
    const user = await newUser({ password: spaced });

    expectRedirectToDashboard(
      await run({ email: user.email, password: spaced }),
    );

    jar.clear();
    const trimmed = await run({ email: user.email, password: spaced.trim() });
    expect(failureOf(trimmed).type).toBe("validation");
    expect(hasSessionCookie()).toBe(false);
  });
});

describe("failed credentials (AUTH-FL-02-AC-2, AC-3, AC-8)", () => {
  it("AUTH-FL-02-AC-2: a wrong password gives the wrong-credentials form error and no session", async () => {
    const user = await newUser();

    const outcome = await run({
      email: user.email,
      password: `${user.password}-wrong`,
    });

    expect(failureOf(outcome)).toEqual({
      type: "validation",
      message: authCopy.login.errors.wrongCredentials,
      fieldErrors: { _form: [authCopy.login.errors.wrongCredentials] },
    });
    expect(hasSessionCookie()).toBe(false);
    await expect(sessionCount(user.id)).resolves.toBe(0);
  });

  it("AUTH-FL-02-AC-3, AC-8: an unknown email gives a result identical to a wrong password", async () => {
    const user = await newUser();

    const wrongPassword = await run({
      email: user.email,
      password: `${user.password}-wrong`,
    });
    const unknownEmail = await run({
      email: uniqueEmail("nobody"),
      password: user.password,
    });

    expect(unknownEmail).toEqual(wrongPassword);
    expect(hasSessionCookie()).toBe(false);
  });

  it("AUTH-FL-02-AC-8: the result carries no Auth message, status or code", async () => {
    const user = await newUser();

    const error = failureOf(
      await run({ email: user.email, password: "wrong-password-1" }),
    );

    const text = JSON.stringify(error).toLowerCase();
    for (const leaked of ["invalid login", "invalid_credentials", "400"]) {
      expect(text).not.toContain(leaked);
    }
    expect(error).not.toHaveProperty("ref");
  });
});

describe("invalid input never reaches Auth (AUTH-FL-02-AC-4)", () => {
  it.each([
    ["empty email", { email: "", password: "x" }, "email"],
    ["malformed email", { email: "not-an-email", password: "x" }, "email"],
    ["empty password", { email: "a@example.test", password: "" }, "password"],
  ])(
    "AUTH-FL-02-AC-4: %s gives a field error and no session",
    async (_name, input, field) => {
      const error = failureOf(await run(input));

      expect(error).toMatchObject({
        type: "validation",
        fieldErrors: { [field]: expect.any(Array) },
      });
      expect(hasSessionCookie()).toBe(false);
    },
  );
});

describe("server failure (AUTH-FL-02-AC-5)", () => {
  it("AUTH-FL-02-AC-5: the login fault seam gives the unexpected error with a ref, no session, and the same credentials succeed without it", async () => {
    const user = await newUser();
    requestFault.value = AUTH_FAULTS.login;

    const error = failureOf(
      await run({ email: user.email, password: user.password }),
    );

    expect(error.type).toBe("unexpected");
    expect(error).toHaveProperty("ref");
    const text = JSON.stringify(error).toLowerCase();
    for (const leaked of ["injected", user.email, user.password]) {
      expect(text).not.toContain(leaked.toLowerCase());
    }
    expect(hasSessionCookie()).toBe(false);
    await expect(sessionCount(user.id)).resolves.toBe(0);

    requestFault.value = null;
    expectRedirectToDashboard(
      await run({ email: user.email, password: user.password }),
    );
  });

  it("AUTH-FL-02-AC-5: another action's fault value does not affect login", async () => {
    const user = await newUser();
    requestFault.value = AUTH_FAULTS.signUp;

    expectRedirectToDashboard(
      await run({ email: user.email, password: user.password }),
    );
  });
});
