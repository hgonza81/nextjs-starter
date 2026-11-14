import { beforeEach, describe, expect, it, vi } from "vitest";

const serverEnv = vi.hoisted(() => ({ NODE_ENV: "production" }));
vi.mock("@/lib/env.server", () => ({ serverEnv }));

// `FORCED_COOKIE_OPTIONS` reads NODE_ENV at module load, so each case
// re-imports the module after setting it.
async function loadFor(nodeEnv: string) {
  serverEnv.NODE_ENV = nodeEnv;
  vi.resetModules();
  return import("./cookie-options");
}

beforeEach(() => {
  serverEnv.NODE_ENV = "production";
});

describe("session cookie options", () => {
  it("AUTH-NFR-02: forces httpOnly, SameSite=Lax and path / on every session cookie", async () => {
    const { FORCED_COOKIE_OPTIONS } = await loadFor("production");

    expect(FORCED_COOKIE_OPTIONS).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it("AUTH-NFR-02: is Secure in production", async () => {
    const { FORCED_COOKIE_OPTIONS } = await loadFor("production");

    expect(FORCED_COOKIE_OPTIONS.secure).toBe(true);
  });

  it.each(["development", "test"])(
    "AUTH-NFR-02: is not Secure in %s (Safari rejects Secure cookies over http://localhost)",
    async (nodeEnv) => {
      const { FORCED_COOKIE_OPTIONS } = await loadFor(nodeEnv);

      expect(FORCED_COOKIE_OPTIONS.secure).toBe(false);
    },
  );

  it("AUTH-NFR-02: overrides weaker options from the library (httpOnly false by default)", async () => {
    const { withForcedCookieOptions } = await loadFor("production");

    const merged = withForcedCookieOptions({
      httpOnly: false,
      sameSite: "none",
      secure: false,
      path: "/somewhere",
    });

    expect(merged).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
    });
  });

  it("AUTH-NFR-02: keeps the library's lifetime options (maxAge, expires)", async () => {
    const { withForcedCookieOptions } = await loadFor("production");
    const expires = new Date("2030-01-01T00:00:00Z");

    const merged = withForcedCookieOptions({ maxAge: 400, expires });

    expect(merged).toMatchObject({ maxAge: 400, expires });
  });

  it("AUTH-NFR-02: a removal cookie (maxAge 0) keeps the forced options so it matches the cookie that was set", async () => {
    const { withForcedCookieOptions } = await loadFor("production");

    const merged = withForcedCookieOptions({ maxAge: 0 });

    expect(merged).toMatchObject({
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
    });
  });
});
