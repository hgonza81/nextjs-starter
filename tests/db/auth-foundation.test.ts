import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type AuthTestUser,
  adminAuthClient,
  createAuthTestUser,
} from "../e2e/helpers/auth-users";
import { resolveLocalSupabase } from "../e2e/helpers/local-supabase";

/**
 * AUTH-T-22 (integration half): the session boundary does not depend on the
 * proxy (AUTH-FL-03-AC-7, mechanism b of docs/architecture.md "Test mechanisms
 * (epic 003)"), and an Auth outage is never "signed out" (AC-6, mechanism d).
 *
 * `getUser()` and `defineAuthedAction` are called directly: no proxy runs, so
 * what they return is decided only by the cookies and by Supabase Auth.
 * Session cookies come from a real GoTrue sign-in through the action client,
 * written into an in-memory jar that stands in for `next/headers`.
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

import { z } from "zod";

import { defineAuthedAction, getUser } from "@/modules/auth";
import { createActionSupabaseClient } from "@/lib/supabase/server";

const SESSION_COOKIE = /^sb-.*-auth-token(\.\d+)?$/;
const BASE64_PREFIX = "base64-";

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

/** Keeps the real header and payload but corrupts the JWT signature. */
function tamperSessionCookie(): void {
  let tampered = 0;
  for (const [name, value] of jar) {
    if (!SESSION_COOKIE.test(name) || !value.startsWith(BASE64_PREFIX)) {
      continue;
    }
    const session = JSON.parse(
      Buffer.from(value.slice(BASE64_PREFIX.length), "base64url").toString(),
    ) as { access_token: string };
    const [header, payload] = session.access_token.split(".");
    session.access_token = `${header}.${payload}.${"A".repeat(43)}`;
    jar.set(
      name,
      BASE64_PREFIX +
        Buffer.from(JSON.stringify(session)).toString("base64url"),
    );
    tampered += 1;
  }
  if (tampered === 0) {
    throw new Error("No session cookie found to tamper with");
  }
}

function stubAuthOutage(): void {
  const realFetch = globalThis.fetch;
  const authUrl = resolveLocalSupabase().url;
  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const target =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (target.startsWith(authUrl)) {
        return Promise.reject(new TypeError("fetch failed"));
      }
      return realFetch(input, init);
    },
  );
}

beforeEach(async () => {
  jar.clear();
  user = await createAuthTestUser();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await user.dispose();
});

describe("getUser without the proxy (AUTH-FL-03-AC-7)", () => {
  it("AUTH-FL-03-AC-7: a real session cookie gives the verified user id", async () => {
    await signIn();

    await expect(getUser()).resolves.toEqual({
      status: "authenticated",
      context: { userId: user.id, claims: {} },
    });
  });

  it("AUTH-FL-03-AC-7: no cookie gives no_session", async () => {
    await expect(getUser()).resolves.toEqual({ status: "no_session" });
  });

  it("AUTH-FL-03-AC-7: a tampered session cookie gives no_session and does not throw", async () => {
    await signIn();
    tamperSessionCookie();

    await expect(getUser()).resolves.toEqual({ status: "no_session" });
  });

  it("AUTH-FL-03-AC-7: a garbage session cookie gives no_session and does not throw", async () => {
    jar.set("sb-127-auth-token", "not-a-session");

    await expect(getUser()).resolves.toEqual({ status: "no_session" });
  });

  it("AUTH-FL-03-AC-7: a session revoked through the admin API is rejected although its JWT is still unexpired (getUser, not getClaims)", async () => {
    const accessToken = await signIn();
    const { error } = await adminAuthClient().auth.admin.signOut(accessToken);
    expect(error).toBeNull();

    await expect(getUser()).resolves.toEqual({ status: "no_session" });
  });
});

describe("Auth outage (AUTH-FL-03-AC-6)", () => {
  it("AUTH-FL-03-AC-6: with a valid cookie and Auth unreachable, getUser reports the outage, not a sign-out", async () => {
    await signIn();
    stubAuthOutage();

    await expect(getUser()).resolves.toEqual({ status: "auth_unreachable" });
  });
});

describe("defineAuthedAction with a real Auth (AUTH-FR-06)", () => {
  const schema = z.object({ note: z.string() });

  it("AUTH-FR-06: without a session the handler does not run and the result is forbidden", async () => {
    const handler = vi.fn().mockResolvedValue("done");
    const action = defineAuthedAction({ name: "test.authed", schema, handler });

    const result = await action({ note: "x" });

    expect(result).toMatchObject({ ok: false, error: { type: "forbidden" } });
    expect(handler).not.toHaveBeenCalled();
  });

  it("AUTH-FR-06: with a tampered session the handler does not run", async () => {
    await signIn();
    tamperSessionCookie();
    const handler = vi.fn().mockResolvedValue("done");
    const action = defineAuthedAction({ name: "test.authed", schema, handler });

    const result = await action({ note: "x" });

    expect(result).toMatchObject({ ok: false, error: { type: "forbidden" } });
    expect(handler).not.toHaveBeenCalled();
  });

  it("AUTH-FR-06: with a real session the handler receives the verified user id", async () => {
    await signIn();
    const handler = vi.fn().mockResolvedValue("done");
    const action = defineAuthedAction({ name: "test.authed", schema, handler });

    const result = await action({ note: "x" });

    expect(result).toEqual({ ok: true, data: "done" });
    expect(handler).toHaveBeenCalledExactlyOnceWith(
      { note: "x" },
      { userId: user.id, claims: {} },
    );
  });

  it("AUTH-FL-03-AC-6: with Auth unreachable the handler does not run and the result is unexpected, not forbidden", async () => {
    await signIn();
    stubAuthOutage();
    const handler = vi.fn().mockResolvedValue("done");
    const action = defineAuthedAction({ name: "test.authed", schema, handler });

    const result = await action({ note: "x" });

    expect(result).toMatchObject({ ok: false, error: { type: "unexpected" } });
    expect(handler).not.toHaveBeenCalled();
  });
});
