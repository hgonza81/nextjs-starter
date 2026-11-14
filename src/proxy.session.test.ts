import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
  },
}));
vi.mock("@/lib/env.server", () => ({ serverEnv: { NODE_ENV: "production" } }));

type SetCookies = (
  cookies: { name: string; value: string; options: object }[],
  headers: Record<string, string>,
) => void;

const session = vi.hoisted(() => ({
  getClaims: vi.fn(),
  onSetCookies: undefined as SetCookies | undefined,
}));
vi.mock("@/lib/supabase/proxy", () => ({
  createProxySupabaseClient: (_request: unknown, onSetCookies: SetCookies) => {
    session.onSetCookies = onSetCookies;
    return { auth: { getClaims: session.getClaims } };
  },
}));

import { proxy } from "@/proxy";

const request = (path = "/dashboard") =>
  new NextRequest(`http://localhost:3000${path}`);

const REFRESHED = [
  {
    name: "sb-127-auth-token",
    value: "refreshed-token",
    options: { httpOnly: true, sameSite: "lax" as const, path: "/" },
  },
];
const CACHE_HEADERS = { "Cache-Control": "private, no-cache, no-store" };

beforeEach(() => {
  session.getClaims.mockReset();
  session.getClaims.mockResolvedValue({ data: null, error: null });
  session.onSetCookies = undefined;
});

describe("proxy session refresh", () => {
  it("AUTH-NFR-02: a refresh rebuilds the response and keeps the CSP on response and request headers", async () => {
    session.getClaims.mockImplementation(async () => {
      session.onSetCookies?.(REFRESHED, CACHE_HEADERS);
      return { data: null, error: null };
    });

    const response = await proxy(request());
    const csp = response.headers.get("Content-Security-Policy");

    expect(csp).toContain("'nonce-");
    expect(
      response.headers.get("x-middleware-request-content-security-policy"),
    ).toBe(csp);
  });

  it("AUTH-NFR-02: the refreshed session cookie is on the response with the forced options", async () => {
    session.getClaims.mockImplementation(async () => {
      session.onSetCookies?.(REFRESHED, CACHE_HEADERS);
      return { data: null, error: null };
    });

    const response = await proxy(request());
    const cookie = response.cookies.get("sb-127-auth-token");

    expect(cookie?.value).toBe("refreshed-token");
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(response.headers.get("set-cookie")).toMatch(/SameSite=lax/i);
  });

  it("AUTH-NFR-02: the cache headers from the refresh are copied so a CDN cannot cache the session", async () => {
    session.getClaims.mockImplementation(async () => {
      session.onSetCookies?.(REFRESHED, CACHE_HEADERS);
      return { data: null, error: null };
    });

    const response = await proxy(request());

    expect(response.headers.get("Cache-Control")).toBe(
      CACHE_HEADERS["Cache-Control"],
    );
  });

  it("AUTH-NFR-02: the refreshed cookie is also written to the request so the page in the same request reads it", async () => {
    const incoming = request();
    session.getClaims.mockImplementation(async () => {
      session.onSetCookies?.(REFRESHED, CACHE_HEADERS);
      return { data: null, error: null };
    });

    await proxy(incoming);

    expect(incoming.cookies.get("sb-127-auth-token")?.value).toBe(
      "refreshed-token",
    );
  });

  it("AUTH-FL-03-AC-7: the proxy never redirects or rejects a request without a session", async () => {
    session.getClaims.mockResolvedValue({
      data: null,
      error: new Error("Auth session missing"),
    });

    const response = await proxy(request("/dashboard"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("Content-Security-Policy")).not.toBeNull();
  });

  it("AUTH-FL-03-AC-6: when Auth is unreachable and getClaims returns an error, the response is still produced with the CSP and no cookie change", async () => {
    session.getClaims.mockResolvedValue({
      data: null,
      error: new Error("fetch failed"),
    });

    const response = await proxy(request("/dashboard"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Security-Policy")).toContain(
      "'nonce-",
    );
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("AUTH-FL-03-AC-6: when getClaims throws because Auth is unreachable, the response is still produced with the CSP and no cookie change", async () => {
    session.getClaims.mockRejectedValue(new TypeError("fetch failed"));

    const response = await proxy(request("/login"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Security-Policy")).toContain(
      "'nonce-",
    );
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("AUTH-FL-03-AC-7: the proxy makes the same non-redirecting answer with and without a session", async () => {
    session.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });

    const response = await proxy(request("/dashboard"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});
