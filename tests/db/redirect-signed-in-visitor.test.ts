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
import { closeAdmin } from "../utils/admin";
import { stubAuthOutage } from "../utils/session-jar";

/**
 * AUTH-T-50 (closes G1): `/login` and `/signup` with Auth down.
 * Requirement: AUTH-FR-08.
 * Criteria: AUTH-FL-05-AC-5 (Auth unreachable: render the form, no redirect,
 * no throw), with AUTH-FL-05-AC-1 and AC-2 as positive controls (a valid
 * session still redirects to /dashboard).
 *
 * `redirectSignedInVisitor` and the two pages are called directly; no proxy
 * runs. `next/headers` is an in-memory cookie jar, users come from the
 * per-test factory, and the outage is the shared `stubAuthOutage` helper.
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

import { redirectSignedInVisitor } from "@/app/_lib/redirect-signed-in-visitor";
import LoginPage from "@/app/login/page";
import SignUpPage from "@/app/signup/page";
import { createActionSupabaseClient } from "@/lib/supabase/server";

const REDIRECT_TO_DASHBOARD = /^NEXT_REDIRECT;[a-z]+;\/dashboard;/;

type Subject = "redirectSignedInVisitor" | "login page" | "signup page";

const subjects: Record<Subject, () => Promise<unknown>> = {
  redirectSignedInVisitor: () => redirectSignedInVisitor(),
  "login page": () => LoginPage(),
  "signup page": () => SignUpPage(),
};
const subjectNames = Object.keys(subjects) as Subject[];

let user: AuthTestUser;

async function signIn(): Promise<void> {
  const supabase = await createActionSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error) throw new Error(`sign-in failed: ${error.message}`);
}

async function settle(
  which: Subject,
): Promise<{ threw: false } | { threw: true; digest: string }> {
  try {
    await subjects[which]();
    return { threw: false };
  } catch (error) {
    return {
      threw: true,
      digest: (error as { digest?: string }).digest ?? String(error),
    };
  }
}

beforeEach(async () => {
  jar.clear();
  user = await createAuthTestUser();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await user.dispose();
});

afterAll(closeAdmin);

describe("Auth unreachable (AUTH-FL-05-AC-5)", () => {
  it.each(subjectNames)(
    "AUTH-FL-05-AC-5: %s renders for a visitor with a valid session cookie, with no redirect and no throw",
    async (which) => {
      await signIn();
      stubAuthOutage();

      await expect(settle(which)).resolves.toEqual({ threw: false });
    },
  );

  it.each(subjectNames)(
    "AUTH-FL-05-AC-5: %s renders for a visitor with no cookie, with no redirect and no throw",
    async (which) => {
      stubAuthOutage();

      await expect(settle(which)).resolves.toEqual({ threw: false });
    },
  );
});

describe("valid session (positive control, AUTH-FL-05-AC-1, AC-2)", () => {
  it.each(subjectNames)(
    "AUTH-FL-05-AC-1, AC-2: %s redirects to /dashboard when Auth is reachable",
    async (which) => {
      await signIn();

      const outcome = await settle(which);

      expect(outcome.threw).toBe(true);
      expect(outcome).toMatchObject({
        digest: expect.stringMatching(REDIRECT_TO_DASHBOARD) as string,
      });
    },
  );
});
