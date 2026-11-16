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
import { resolveLocalSupabase } from "../e2e/helpers/local-supabase";
import { adminSql, closeAdmin } from "../utils/admin";

/**
 * AUTH-T-37 (integration half): sign-out against real GoTrue.
 * Requirement: AUTH-FR-07.
 * Criteria: AUTH-FL-04-AC-1, AC-4 (server half), AC-6, AC-7 (local scope),
 * and the `forbidden` result the button handles (session already gone).
 *
 * The `signOut` Server Action is called directly. `next/headers` is an
 * in-memory cookie jar plus a controllable `x-fault` header; users come from
 * the per-test factory. Two sessions of one user are two separate sign-ins,
 * each with its own jar.
 */

vi.mock("@/lib/env", async () => {
  const { url, anonKey } = resolveLocalSupabase();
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

import { AUTH_FAULTS } from "@/lib/fault-injection";
import { getUser, login, signOut } from "@/modules/auth";

const SESSION_COOKIE = /^sb-.*-auth-token(\.\d+)?$/;
const REDIRECT_TO_LOGIN = /^NEXT_REDIRECT;[a-z]+;\/login;/;

type Tokens = { accessToken: string; refreshToken: string };

const users: AuthTestUser[] = [];

async function newUser(): Promise<AuthTestUser> {
  const user = await createAuthTestUser();
  users.push(user);
  return user;
}

/** Signs in through the real login action; leaves its cookies in the jar. */
async function signIn(user: AuthTestUser): Promise<void> {
  await login({ email: user.email, password: user.password }).catch(
    () => undefined, // a successful login redirects (throws)
  );
}

/** Live (non-empty) session cookies currently in the jar. */
function liveSessionCookies(): [string, string][] {
  return [...jar].filter(
    ([name, value]) => SESSION_COOKIE.test(name) && value !== "",
  );
}

/** Reads the tokens out of the (maybe chunked) session cookie in the jar. */
function tokensInJar(): Tokens {
  const joined = liveSessionCookies()
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, value]) => value)
    .join("");
  const session = JSON.parse(
    Buffer.from(joined.slice("base64-".length), "base64url").toString("utf8"),
  ) as { access_token: string; refresh_token: string };
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
  };
}

/** Moves the cookies of the current browser out of the jar and returns them. */
function takeJar(): Map<string, string> {
  const copy = new Map(jar);
  jar.clear();
  return copy;
}

function putJar(saved: Map<string, string>): void {
  jar.clear();
  for (const [name, value] of saved) jar.set(name, value);
}

async function runSignOut() {
  return signOut({}).then(
    (result) => ({ kind: "result" as const, result }),
    (thrown: unknown) => ({
      kind: "redirect" as const,
      digest: (thrown as { digest?: string }).digest ?? "",
    }),
  );
}

async function refresh(refreshToken: string): Promise<Response> {
  const { url, anonKey } = resolveLocalSupabase();
  return fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: anonKey, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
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

describe("successful sign-out (AUTH-FR-07)", () => {
  it("AUTH-FL-04-AC-1: redirects to /login and the session no longer exists in Auth", async () => {
    const user = await newUser();
    await signIn(user);
    await expect(sessionCount(user.id)).resolves.toBe(1);

    const outcome = await runSignOut();

    expect(outcome.kind).toBe("redirect");
    if (outcome.kind === "redirect") {
      expect(outcome.digest).toMatch(REDIRECT_TO_LOGIN);
    }
    await expect(sessionCount(user.id)).resolves.toBe(0);
  });

  it("AUTH-FL-04-AC-6: the Auth cookies are removed from the response", async () => {
    const user = await newUser();
    await signIn(user);
    expect(liveSessionCookies().length).toBeGreaterThan(0);

    await runSignOut();

    expect(liveSessionCookies()).toEqual([]);
  });

  it("AUTH-FL-04-AC-1: the old refresh token no longer yields a session", async () => {
    const user = await newUser();
    await signIn(user);
    const { refreshToken } = tokensInJar();

    await runSignOut();

    const response = await refresh(refreshToken);
    expect(response.ok).toBe(false);
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
  });

  it("AUTH-FL-04-AC-1: the old access token is rejected by getUser() even if a stale cookie is replayed", async () => {
    const user = await newUser();
    await signIn(user);
    const replay = new Map(jar);

    await runSignOut();
    putJar(replay);

    await expect(getUser()).resolves.toMatchObject({ status: "no_session" });
  });
});

describe("local scope (AUTH-FL-04-AC-7)", () => {
  it("AUTH-FL-04-AC-7: signing out one session leaves a second session of the same user working", async () => {
    const user = await newUser();
    await signIn(user);
    const first = takeJar();
    await signIn(user);
    const second = takeJar();
    const secondTokens = (() => {
      putJar(second);
      return tokensInJar();
    })();
    await expect(sessionCount(user.id)).resolves.toBe(2);

    putJar(first);
    const firstTokens = tokensInJar();
    await runSignOut();

    await expect(sessionCount(user.id)).resolves.toBe(1);
    expect((await refresh(firstTokens.refreshToken)).ok).toBe(false);
    expect((await refresh(secondTokens.refreshToken)).ok).toBe(true);
    putJar(second);
    await expect(getUser()).resolves.toMatchObject({
      status: "authenticated",
    });
  });
});

describe("failure and already-signed-out results", () => {
  it("AUTH-FL-04-AC-4: a server failure returns an unexpected result with a ref and keeps the session", async () => {
    const user = await newUser();
    await signIn(user);
    requestFault.value = AUTH_FAULTS.signOut;

    const outcome = await runSignOut();

    expect(outcome.kind).toBe("result");
    if (outcome.kind === "result" && !outcome.result.ok) {
      expect(outcome.result.error.type).toBe("unexpected");
      expect(outcome.result.error).toHaveProperty("ref");
    } else {
      throw new Error(
        `Expected a failed result, got ${JSON.stringify(outcome)}`,
      );
    }
    await expect(sessionCount(user.id)).resolves.toBe(1);
    expect(liveSessionCookies().length).toBeGreaterThan(0);
  });

  it("AUTH-FL-04-AC-4: after a failure the retry (fault gone) signs out", async () => {
    const user = await newUser();
    await signIn(user);
    requestFault.value = AUTH_FAULTS.signOut;
    await runSignOut();
    requestFault.value = null;

    const retry = await runSignOut();

    expect(retry.kind).toBe("redirect");
    await expect(sessionCount(user.id)).resolves.toBe(0);
  });

  it("AUTH-FR-07: with no session (already signed out elsewhere) the action returns forbidden, never an error page", async () => {
    const outcome = await runSignOut();

    expect(outcome.kind).toBe("result");
    if (outcome.kind === "result" && !outcome.result.ok) {
      expect(outcome.result.error.type).toBe("forbidden");
    } else {
      throw new Error(`Expected forbidden, got ${JSON.stringify(outcome)}`);
    }
  });

  it("AUTH-FR-07: a session revoked elsewhere makes sign-out return forbidden", async () => {
    const user = await newUser();
    await signIn(user);
    await adminSql()`delete from auth.sessions where user_id = ${user.id}`;

    const outcome = await runSignOut();

    expect(outcome.kind).toBe("result");
    if (outcome.kind === "result" && !outcome.result.ok) {
      expect(outcome.result.error.type).toBe("forbidden");
    } else {
      throw new Error(`Expected forbidden, got ${JSON.stringify(outcome)}`);
    }
  });
});
