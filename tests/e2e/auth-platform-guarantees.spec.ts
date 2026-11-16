import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import type { Cookie, Page, Response } from "@playwright/test";

// `copy.ts` is a dependency-free constants file written to be shared with
// tests (AUTH-FR-14); the public API pulls in server-only code.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import { newId, randomSuffix, uniqueEmail } from "../utils/ids";
import {
  createAuthTestUser,
  disposeUserByEmail,
  type AuthTestUser,
} from "./helpers/auth-users";
import { expect, test } from "./helpers/fixtures";

// Cross-cutting platform guarantees of the auth screens (AUTH-T-39), on the
// production build with real local Supabase.
// Requirements: AUTH-NFR-02 (session cookies, no browser Supabase client),
// AUTH-NFR-03 (client files import `@/lib/zod-jitless`, so the shared schema
// never trips the CSP), AUTH-NFR-06 (tests). Spike outcome: ADR 0018, items
// 1 and 7 (`Secure` is observable because the build is a production build and
// Chromium stores `Secure` cookies set over http://localhost).
//
// Every `auth-*.spec.ts` file imports `test` from `./helpers/fixtures`, so all
// of them already run under the CSP-violation fixture (PH-AC-78). The tests
// below add an explicit assertion per screen, after the form was submitted.

const { signUp, login, dashboard, shared } = authCopy;

const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;
const VERIFIER_COOKIE = /^sb-.+-code-verifier$/;
const PAST = 1_000_000_000; // 2001: long expired, no clock needed

const seeded: { dispose: () => Promise<void> }[] = [];
const createdEmails: string[] = [];

test.afterEach(async () => {
  for (const email of createdEmails.splice(0)) await disposeUserByEmail(email);
  for (const user of seeded.splice(0)) await user.dispose();
});

async function newUser(): Promise<AuthTestUser> {
  const user = await createAuthTestUser();
  seeded.push(user);
  return user;
}

async function fillLogin(
  page: Page,
  user: Pick<AuthTestUser, "email" | "password">,
): Promise<void> {
  await page.getByLabel(shared.emailLabel).fill(user.email);
  await page
    .getByLabel(shared.passwordLabel, { exact: true })
    .fill(user.password);
}

async function logIn(page: Page, user: AuthTestUser): Promise<void> {
  await page.goto("/login");
  await fillLogin(page, user);
  await page.getByRole("button", { name: login.submit }).click();
  await page.waitForURL("**/dashboard");
}

async function signUpNew(page: Page): Promise<void> {
  const email = uniqueEmail("platform");
  createdEmails.push(email);
  const password = `Pw-${randomSuffix(4)}-${newId().slice(0, 4)}`;
  await page.goto("/signup");
  await page.getByLabel(signUp.firstNameLabel).fill("Ana");
  await page.getByLabel(signUp.lastNameLabel).fill("García");
  await page.getByLabel(shared.emailLabel).fill(email);
  await page.getByLabel(shared.passwordLabel, { exact: true }).fill(password);
  await page.getByLabel(signUp.confirmPasswordLabel).fill(password);
  await page
    .getByLabel(signUp.companyNameLabel)
    .fill(`Acme ${randomSuffix(3)}`);
  await page.getByRole("button", { name: signUp.submit }).click();
  await page.waitForURL("**/dashboard");
}

const logOut = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: dashboard.logOut });

// ---- cookie helpers --------------------------------------------------------

async function authCookies(page: Page): Promise<Cookie[]> {
  return (await page.context().cookies()).filter(
    (cookie) =>
      SESSION_COOKIE.test(cookie.name) || VERIFIER_COOKIE.test(cookie.name),
  );
}

async function sessionCookies(page: Page): Promise<Cookie[]> {
  return (await page.context().cookies()).filter((cookie) =>
    SESSION_COOKIE.test(cookie.name),
  );
}

function expectHardenedFlags(cookies: Cookie[]): void {
  expect(cookies.length).toBeGreaterThan(0);
  for (const cookie of cookies) {
    expect(cookie.httpOnly, `${cookie.name} httpOnly`).toBe(true);
    expect(cookie.secure, `${cookie.name} secure`).toBe(true);
    expect(cookie.sameSite, `${cookie.name} sameSite`).toBe("Lax");
    expect(cookie.path, `${cookie.name} path`).toBe("/");
  }
}

/** The names that script can read: none may be an Auth cookie. */
async function scriptVisibleCookie(page: Page): Promise<string> {
  return page.evaluate(() => document.cookie);
}

/** Raw `Set-Cookie` header lines of a response, for the Auth cookies. */
async function authSetCookies(response: Response): Promise<string[]> {
  const headers = await response.headersArray();
  return headers
    .filter((header) => header.name.toLowerCase() === "set-cookie")
    .map((header) => header.value)
    .filter((line) => line.startsWith("sb-"));
}

function expectRawFlags(line: string): void {
  expect(line).toMatch(/;\s*HttpOnly/i);
  expect(line).toMatch(/;\s*Secure/i);
  expect(line).toMatch(/;\s*SameSite=lax/i);
  expect(line).toMatch(/;\s*Path=\//i);
}

// ---------------------------------------------------------------------------

test.describe("CSP: no violation after submitting the forms (AUTH-NFR-03)", () => {
  test("AUTH-NFR-03, AUTH-FL-01: the sign-up form validates and submits with zero CSP violations", async ({
    page,
    cspViolations,
  }) => {
    await page.goto("/signup");

    // An empty submit runs the shared Zod schema in the browser.
    await page.getByRole("button", { name: signUp.submit }).click();
    await expect(
      page.getByText(signUp.errors.firstNameRequired, { exact: true }),
    ).toBeVisible();
    await signUpNew(page);

    expect(cspViolations).toEqual([]);
  });

  test("AUTH-NFR-03, AUTH-FL-02: the login form validates and submits with zero CSP violations", async ({
    page,
    cspViolations,
  }) => {
    const user = await newUser();
    await page.goto("/login");

    await page.getByRole("button", { name: login.submit }).click();
    await expect(
      page.getByText(shared.emailRequired, { exact: true }),
    ).toBeVisible();
    await fillLogin(page, user);
    await page.getByRole("button", { name: login.submit }).click();
    await page.waitForURL("**/dashboard");

    expect(cspViolations).toEqual([]);
  });

  test("AUTH-NFR-03, AUTH-FL-02: a rejected login (the server-error path of the form) raises no CSP violation", async ({
    page,
    cspViolations,
  }) => {
    const user = await newUser();
    await page.goto("/login");

    await fillLogin(page, { email: user.email, password: "Wrong-password-1" });
    await page.getByRole("button", { name: login.submit }).click();
    await expect(page.getByRole("alert")).toBeVisible();

    expect(cspViolations).toEqual([]);
  });

  test("AUTH-NFR-03, AUTH-FL-04: the dashboard and the Log out control raise no CSP violation", async ({
    page,
    cspViolations,
  }) => {
    const user = await newUser();
    await logIn(page, user);

    await logOut(page).click();
    await page.waitForURL("**/login");

    expect(cspViolations).toEqual([]);
  });
});

test.describe("session cookie flags (AUTH-NFR-02, ADR 0018)", () => {
  test("AUTH-NFR-02: after sign-up every Auth cookie is httpOnly, Secure, SameSite=Lax, path / and unreadable by script", async ({
    page,
  }) => {
    await signUpNew(page);

    expectHardenedFlags(await authCookies(page));
    expect((await sessionCookies(page)).length).toBeGreaterThan(0);
    expect(await scriptVisibleCookie(page)).not.toContain("sb-");
  });

  test("AUTH-NFR-02: after login the session cookie has the hardened flags, in storage and on the wire, and script cannot read it", async ({
    page,
  }) => {
    const user = await newUser();
    await page.goto("/login");
    await fillLogin(page, user);
    const loginResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.request().headers()["next-action"] !== undefined,
    );

    await page.getByRole("button", { name: login.submit }).click();
    const lines = await authSetCookies(await loginResponse);
    await page.waitForURL("**/dashboard");

    expect(lines.length).toBeGreaterThan(0);
    lines.forEach(expectRawFlags);
    expectHardenedFlags(await sessionCookies(page));
    expect(await scriptVisibleCookie(page)).not.toContain("sb-");
  });

  test("AUTH-NFR-02: a token refresh in the proxy re-issues the session cookie with the same hardened flags", async ({
    page,
  }) => {
    const user = await newUser();
    await logIn(page, user);
    const [original] = await sessionCookies(page);
    const stored = JSON.parse(
      Buffer.from(
        original!.value.replace(/^base64-/, ""),
        "base64url",
      ).toString("utf8"),
    ) as { expires_at: number };
    const expired = Buffer.from(
      JSON.stringify({ ...stored, expires_at: PAST }),
    ).toString("base64url");
    await page.context().clearCookies({ name: SESSION_COOKIE });
    await page
      .context()
      .addCookies([{ ...original!, value: `base64-${expired}` }]);

    const response = await page.goto("/dashboard");
    const lines = await authSetCookies(response!);

    expect(lines.length, "the proxy refreshed the session").toBeGreaterThan(0);
    lines.forEach(expectRawFlags);
    const [refreshed] = await sessionCookies(page);
    expect(refreshed!.value).not.toBe(`base64-${expired}`);
    expectHardenedFlags(await sessionCookies(page));
    expect(await scriptVisibleCookie(page)).not.toContain("sb-");
  });

  test("AUTH-NFR-02, AUTH-FL-04-AC-6: sign-out expires every Auth cookie with the same flags and leaves none in the browser", async ({
    page,
  }) => {
    const user = await newUser();
    await logIn(page, user);
    expect((await authCookies(page)).length).toBeGreaterThan(0);
    const signOutResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.request().headers()["next-action"] !== undefined,
    );

    await logOut(page).click();
    const lines = await authSetCookies(await signOutResponse);
    await page.waitForURL("**/login");

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).toMatch(/Max-Age=0/i);
      expectRawFlags(line);
    }
    expect(await authCookies(page)).toEqual([]);
    expect(await scriptVisibleCookie(page)).not.toContain("sb-");
  });
});

test.describe("no browser Supabase client in the bundle (AUTH-NFR-02, ADR 0018)", () => {
  const STATIC_DIR = join(process.cwd(), ".next", "static");
  // Markers of a browser-side Supabase/GoTrue client. The Supabase URL and
  // anon key are inlined into server bundles only; in client chunks they would
  // mean a browser client exists.
  const FORBIDDEN = [
    "createBrowserClient",
    "GoTrueClient",
    "@supabase/ssr",
    "@supabase/supabase-js",
    "@supabase/auth-js",
    "onAuthStateChange",
    "/auth/v1/",
    ":54321",
  ];

  function filesUnder(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? filesUnder(path) : [path];
    });
  }

  test("AUTH-NFR-02: no client chunk contains a Supabase browser client", () => {
    const chunks = filesUnder(STATIC_DIR).filter((path) =>
      /\.(js|mjs|css\.map|js\.map)$/.test(path),
    );
    expect(
      chunks.length,
      "client chunks found in .next/static",
    ).toBeGreaterThan(0);

    const hits = chunks.flatMap((path) => {
      const text = readFileSync(path, "utf8");
      return FORBIDDEN.filter((marker) => text.includes(marker)).map(
        (marker) => `${marker} in ${path.slice(STATIC_DIR.length)}`,
      );
    });

    expect(hits).toEqual([]);
  });

  test("AUTH-NFR-02: the scripts the auth pages actually load contain no Supabase browser client", async ({
    page,
  }) => {
    const scripts = new Map<string, Promise<string>>();
    page.on("response", (response) => {
      if (
        response.request().resourceType() === "script" &&
        response.status() === 200
      ) {
        scripts.set(response.url(), response.text());
      }
    });

    for (const path of ["/login", "/signup"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }

    expect(scripts.size, "scripts loaded by the pages").toBeGreaterThan(0);
    const hits: string[] = [];
    for (const [url, body] of scripts) {
      const text = await body;
      for (const marker of FORBIDDEN) {
        if (text.includes(marker)) hits.push(`${marker} in ${url}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
