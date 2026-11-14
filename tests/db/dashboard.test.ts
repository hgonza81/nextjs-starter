import { isValidElement, type ReactElement } from "react";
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
  adminAuthClient,
  createAuthTestUser,
  type AuthTestUser,
} from "../e2e/helpers/auth-users";
import { adminSql, closeAdmin } from "../utils/admin";
import { randomSuffix } from "../utils/ids";
import { stubAuthOutage, tamperSessionCookie } from "../utils/session-jar";

/**
 * AUTH-T-34 (integration half): the dashboard guards and data rules.
 * Requirements: AUTH-FR-06, AUTH-FR-12.
 * Criteria: AUTH-FL-03-AC-5, AC-7, AC-8, AC-9, AC-11 (plus AC-6, cheap here).
 * Mechanisms (docs/architecture.md "Test mechanisms (epic 003)"): b, c, d, d2.
 *
 * The dashboard layout and page are called directly: no proxy runs, so the
 * outcome depends only on the cookies and on Supabase Auth. Users come from
 * the per-test factory.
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
  headers: async () => ({ get: () => null }),
}));

// Real modules by default; a test can make one function reject once (d2).
vi.mock("@/modules/tenants", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/tenants")>();
  return { ...actual, getActiveTenant: vi.fn(actual.getActiveTenant) };
});
vi.mock("@/modules/users", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/users")>();
  return { ...actual, getOwnProfile: vi.fn(actual.getOwnProfile) };
});

import DashboardLayout from "@/app/dashboard/layout";
import DashboardPage from "@/app/dashboard/page";
import { AppError } from "@/lib/errors";
import { createActionSupabaseClient } from "@/lib/supabase/server";
import { getActiveTenant } from "@/modules/tenants";
import { getOwnProfile } from "@/modules/users";

const CHILD = "child-content-marker";
const REDIRECT_TO_LOGIN = /^NEXT_REDIRECT;[a-z]+;\/login;/;

type Guarded = "layout" | "page";
type Outcome =
  { kind: "returned"; value: unknown } | { kind: "threw"; error: unknown };

const guarded: Record<Guarded, () => Promise<unknown>> = {
  layout: () => DashboardLayout({ children: CHILD }),
  page: () => DashboardPage(),
};

async function run(which: Guarded): Promise<Outcome> {
  return guarded[which]().then(
    (value): Outcome => ({ kind: "returned", value }),
    (error: unknown): Outcome => ({ kind: "threw", error }),
  );
}

function expectRedirectToLogin(outcome: Outcome): void {
  expect(outcome.kind).toBe("threw");
  if (outcome.kind === "threw") {
    expect((outcome.error as { digest?: string }).digest).toMatch(
      REDIRECT_TO_LOGIN,
    );
  }
}

function expectPlainFailure(outcome: Outcome): void {
  expect(outcome.kind).toBe("threw");
  if (outcome.kind === "threw") {
    // A redirect carries a NEXT_REDIRECT digest; a platform error page does not.
    expect((outcome.error as { digest?: string }).digest ?? "").not.toMatch(
      /^NEXT_REDIRECT/,
    );
  }
}

let user: AuthTestUser;

async function signIn(): Promise<string> {
  const supabase = await createActionSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error || !data.session) {
    throw new Error(`sign-in failed: ${error?.message ?? "no session"}`);
  }
  return data.session.access_token;
}

async function tenantIdsCreatedBy(userId: string): Promise<string[]> {
  const rows = await adminSql()<{ id: string }[]>`
    select id from public.tenants where created_by = ${userId}`;
  return rows.map((row) => row.id);
}

/** Captures the JSON log lines written while `body` runs. */
async function captureLogs(
  body: () => Promise<unknown>,
): Promise<Record<string, unknown>[]> {
  const lines: string[] = [];
  const spy = vi
    .spyOn(process.stdout, "write")
    .mockImplementation((chunk: string | Uint8Array) => {
      lines.push(
        typeof chunk === "string" ? chunk : Buffer.from(chunk).toString(),
      );
      return true;
    });
  try {
    await body();
  } finally {
    spy.mockRestore();
  }
  return lines
    .flatMap((chunk) => chunk.split("\n"))
    .filter((line) => line.trim().startsWith("{"))
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

beforeEach(async () => {
  jar.clear();
  user = await createAuthTestUser();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.mocked(getActiveTenant).mockClear();
  vi.mocked(getOwnProfile).mockClear();
  await user.dispose();
});

afterAll(closeAdmin);

describe("a verified user (positive control)", () => {
  it("AUTH-FR-06, AUTH-FR-12: the layout shows the active company and the page renders", async () => {
    await signIn();

    const layout = await run("layout");
    const page = await run("page");

    expect(layout.kind).toBe("returned");
    const element = (layout as { value: ReactElement<Record<string, unknown>> })
      .value;
    expect(isValidElement(element)).toBe(true);
    expect(element.props.companyName).toBe(user.companyName);
    expect(element.props.children).toBe(CHILD);
    expect(page.kind).toBe("returned");
  });
});

describe("session boundary without the proxy (AUTH-FL-03-AC-7, AC-5)", () => {
  it.each<Guarded>(["layout", "page"])(
    "AUTH-FL-03-AC-7: the %s with no cookie redirects to /login and returns no content",
    async (which) => {
      const outcome = await run(which);

      expectRedirectToLogin(outcome);
      expect(getActiveTenant).not.toHaveBeenCalled();
      expect(getOwnProfile).not.toHaveBeenCalled();
    },
  );

  it.each<Guarded>(["layout", "page"])(
    "AUTH-FL-03-AC-7, AC-5: the %s with a tampered session cookie redirects to /login (no 500) and reads no data",
    async (which) => {
      await signIn();
      tamperSessionCookie(jar);

      const outcome = await run(which);

      expectRedirectToLogin(outcome);
      expect(getActiveTenant).not.toHaveBeenCalled();
      expect(getOwnProfile).not.toHaveBeenCalled();
    },
  );

  it.each<Guarded>(["layout", "page"])(
    "AUTH-FL-03-AC-5: the %s with a garbage session cookie redirects to /login",
    async (which) => {
      jar.set("sb-127-auth-token", "not-a-session");

      expectRedirectToLogin(await run(which));
    },
  );

  it.each<Guarded>(["layout", "page"])(
    "AUTH-FL-03-AC-7: the %s rejects a session revoked through the admin API although its JWT is unexpired",
    async (which) => {
      const accessToken = await signIn();
      const { error } = await adminAuthClient().auth.admin.signOut(accessToken);
      expect(error).toBeNull();

      expectRedirectToLogin(await run(which));
    },
  );
});

describe("Auth outage (AUTH-FL-03-AC-6)", () => {
  it.each<Guarded>(["layout", "page"])(
    "AUTH-FL-03-AC-6: the %s throws the error-page failure, not a redirect, when Auth is unreachable",
    async (which) => {
      await signIn();
      stubAuthOutage();

      const outcome = await run(which);

      expectPlainFailure(outcome);
      expect(getActiveTenant).not.toHaveBeenCalled();
    },
  );
});

describe("broken account state (AUTH-FL-03-AC-8)", () => {
  it("AUTH-FL-03-AC-8: a verified user without a membership gets the error outcome and exactly one log entry with no secrets", async () => {
    await signIn();
    await adminSql()`delete from public.memberships where user_id = ${user.id}`;

    let outcome: Outcome | undefined;
    const entries = await captureLogs(async () => {
      outcome = await run("layout");
    });

    expectPlainFailure(outcome as Outcome);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      event: "dashboard.no_membership",
      level: "error",
    });
    expectNoSecrets(entries[0]);
  });

  it("AUTH-FL-03-AC-8: a verified user without a profile gets the error outcome and exactly one log entry with no secrets", async () => {
    await signIn();
    // Deleting the profile cascades the membership; the company is removed
    // first because `created_by` would be nulled and cleanup could not find it.
    const tenantIds = await tenantIdsCreatedBy(user.id);
    await adminSql()`delete from public.tenants where id in ${adminSql()(tenantIds)}`;
    await adminSql()`delete from public.profiles where id = ${user.id}`;

    let outcome: Outcome | undefined;
    const entries = await captureLogs(async () => {
      outcome = await run("page");
    });

    expectPlainFailure(outcome as Outcome);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      event: "dashboard.no_profile",
      level: "error",
    });
    expectNoSecrets(entries[0]);
  });

  function expectNoSecrets(entry: unknown): void {
    const text = JSON.stringify(entry);
    const secrets = [
      user.email,
      user.password,
      user.id,
      user.firstName,
      user.lastName,
      user.companyName,
      ...[...jar.values()],
    ];
    for (const secret of secrets) {
      expect(text).not.toContain(secret);
    }
  }
});

describe("failing database read (AUTH-FL-03-AC-11)", () => {
  it("AUTH-FL-03-AC-11: the layout throws and returns no content when the tenant read fails", async () => {
    await signIn();
    vi.mocked(getActiveTenant).mockRejectedValueOnce(
      new AppError("unexpected", "Something went wrong."),
    );

    const outcome = await run("layout");

    expectPlainFailure(outcome);
    expect(outcome.kind).toBe("threw");
  });

  it("AUTH-FL-03-AC-11: the page throws and returns no content when the profile read fails", async () => {
    await signIn();
    vi.mocked(getOwnProfile).mockRejectedValueOnce(
      new AppError("unexpected", "Something went wrong."),
    );

    const outcome = await run("page");

    expectPlainFailure(outcome);
    expect(outcome.kind).toBe("threw");
  });

  it("AUTH-FL-03-AC-11: a failing read is not logged as a missing membership", async () => {
    await signIn();
    vi.mocked(getActiveTenant).mockRejectedValueOnce(
      new AppError("unexpected", "Something went wrong."),
    );

    const entries = await captureLogs(() => run("layout"));

    expect(entries.map((entry) => entry.event)).not.toContain(
      "dashboard.no_membership",
    );
  });
});

describe("active company rule against the real database (AUTH-FL-03-AC-9)", () => {
  const LOW_ID_PREFIX = "00000000-0000-4000-8000-";
  const HIGH_ID_PREFIX = "ffffffff-ffff-4fff-8fff-";

  /**
   * `same-as-original` copies the timestamp inside SQL: reading it into a JS
   * `Date` would truncate microseconds and break the "equal" premise.
   */
  async function addMembership(input: {
    tenantId: string;
    name: string;
    createdAt: Date | "same-as-original";
  }): Promise<void> {
    const sql = adminSql();
    await sql`insert into public.tenants (id, name, created_by)
      values (${input.tenantId}, ${input.name}, ${user.id})`;
    if (input.createdAt === "same-as-original") {
      await sql`insert into public.memberships (tenant_id, user_id, created_at)
        select ${input.tenantId}, ${user.id}, created_at
        from public.memberships where user_id = ${user.id}`;
      const [check] = await sql<{ n: number }[]>`
        select count(distinct created_at)::int as n
        from public.memberships where user_id = ${user.id}`;
      expect(check?.n).toBe(1); // the premise: the timestamps really are equal
      return;
    }
    await sql`insert into public.memberships (tenant_id, user_id, created_at)
      values (${input.tenantId}, ${user.id}, ${input.createdAt})`;
  }

  function activeNameOf(): Promise<string | undefined> {
    return getActiveTenant({ userId: user.id, claims: {} }).then((outcome) =>
      outcome.status === "found" ? outcome.tenant.name : undefined,
    );
  }

  it("AUTH-FL-03-AC-9: with equal created_at the lower tenant_id wins (lower than the original)", async () => {
    await addMembership({
      tenantId: `${LOW_ID_PREFIX}${randomSuffix(6)}`,
      name: "Low id company",
      createdAt: "same-as-original",
    });

    await expect(activeNameOf()).resolves.toBe("Low id company");
  });

  it("AUTH-FL-03-AC-9: with equal created_at the lower tenant_id wins (higher than the original)", async () => {
    await addMembership({
      tenantId: `${HIGH_ID_PREFIX}${randomSuffix(6)}`,
      name: "High id company",
      createdAt: "same-as-original",
    });

    await expect(activeNameOf()).resolves.toBe(user.companyName);
  });

  it("AUTH-FL-03-AC-9: an earlier membership wins even with a higher tenant_id", async () => {
    await addMembership({
      tenantId: `${HIGH_ID_PREFIX}${randomSuffix(6)}`,
      name: "Earlier company",
      createdAt: new Date("2000-01-01T00:00:00Z"),
    });

    await expect(activeNameOf()).resolves.toBe("Earlier company");
  });

  it("AUTH-FL-03-AC-9: a later membership does not win even with a lower tenant_id", async () => {
    await addMembership({
      tenantId: `${LOW_ID_PREFIX}${randomSuffix(6)}`,
      name: "Later company",
      createdAt: new Date("2999-01-01T00:00:00Z"),
    });

    await expect(activeNameOf()).resolves.toBe(user.companyName);
  });

  it("AUTH-FR-12: a user with no membership gets the no_membership outcome", async () => {
    await adminSql()`delete from public.memberships where user_id = ${user.id}`;

    await expect(
      getActiveTenant({ userId: user.id, claims: {} }),
    ).resolves.toEqual({ status: "no_membership" });
  });
});
