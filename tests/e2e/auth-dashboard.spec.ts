import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Cookie, Page } from "@playwright/test";

// `copy.ts` is a dependency-free constants file written to be shared with
// tests (AUTH-FR-14); the public API pulls in server-only code.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import {
  createAuthTestUser,
  deleteMembershipsOf,
  deleteProfileAndTenantsOf,
  holdProfilesLock,
  saveSignedInState,
  type AuthTestUser,
} from "./helpers/auth-users";
import { expect, test as base } from "./helpers/fixtures";
import { AUTH_PORT, findLogEntries } from "./helpers/server-log";

// E2E of /dashboard access, session handling and the signed-in redirects on
// the production build with real local Supabase (AUTH-T-35).
// Wireframes: specs/003-auth-memberships/wireframes.md section 3.
//
// Not here, by decision (tasks.md AUTH-T-35, architecture "Test mechanisms
// (epic 003)" (d)): the Auth outage on /dashboard and /login. The browser
// cannot intercept the server's calls to Auth, `NEXT_PUBLIC_SUPABASE_URL` is
// inlined into the shared build (a second server cannot be pointed at a dead
// Auth URL), and there is no production seam by design. It is covered by
// tests/db/dashboard.test.ts and src/proxy.session.test.ts.

const { dashboard: copy, login: loginCopy, shared } = authCopy;

const AUTH_BASE_URL = `http://localhost:${AUTH_PORT}`;
const ERROR_TITLE = "Something went wrong";
const SIGNED_OUT = { cookies: [], origins: [] };

// One signed-in user per worker, signed in once through the real /login
// screen; every test of that group reuses the saved storage state.
type WorkerFixtures = { worker: { user: AuthTestUser; statePath: string } };

const test = base.extend<object, WorkerFixtures>({
  worker: [
    async ({ browser }, provide, workerInfo) => {
      const user = await createAuthTestUser();
      const dir = join(tmpdir(), `e2e-dashboard-${workerInfo.workerIndex}`);
      mkdirSync(dir, { recursive: true });
      const statePath = join(dir, `${user.id}.json`);
      try {
        await saveSignedInState(browser, AUTH_BASE_URL, user, statePath);
        await provide({ user, statePath });
      } finally {
        await user.dispose();
      }
    },
    { scope: "worker" },
  ],
  storageState: async ({ worker }, provide) => {
    await provide(worker.statePath);
  },
});

const seeded: { dispose: () => Promise<void> }[] = [];

test.afterEach(async () => {
  for (const user of seeded.splice(0)) await user.dispose();
});

/** A throwaway user of this test only; signs in through the real form. */
async function signInNewUser(
  page: Page,
  overrides: Parameters<typeof createAuthTestUser>[0] = {},
): Promise<AuthTestUser> {
  const user = await createAuthTestUser(overrides);
  seeded.push(user);
  await page.goto("/login");
  await page.getByLabel(shared.emailLabel).fill(user.email);
  await page
    .getByLabel(shared.passwordLabel, { exact: true })
    .fill(user.password);
  await page.getByRole("button", { name: loginCopy.submit }).click();
  await page.waitForURL("**/dashboard");
  return user;
}

const heading1 = (page: Page) => page.getByRole("heading", { level: 1 });
const topBar = (page: Page) => page.getByRole("banner");

/** Full text of every response with a status of 500 or more, as they happen. */
function collectServerErrors(page: Page): () => number[] {
  const statuses: number[] = [];
  page.on("response", (response) => {
    if (response.status() >= 500) statuses.push(response.status());
  });
  return () => statuses;
}

// ---- cookie helpers (session cookie = base64url JSON, maybe chunked) ------

type StoredSession = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  [key: string]: unknown;
};

const COOKIE_PREFIX = "base64-";

function sessionCookies(cookies: Cookie[]): Cookie[] {
  return cookies
    .filter((cookie) => /^sb-.+-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function readSession(cookies: Cookie[]): {
  baseName: string;
  session: StoredSession;
} {
  const parts = sessionCookies(cookies);
  const baseName = (parts[0]?.name ?? "").replace(/\.\d+$/, "");
  const joined = parts.map((cookie) => cookie.value).join("");
  const json = Buffer.from(
    joined.slice(COOKIE_PREFIX.length),
    "base64url",
  ).toString("utf8");
  return { baseName, session: JSON.parse(json) as StoredSession };
}

/** Replaces the session cookie (all chunks) with one holding `session`. */
async function writeSession(
  page: Page,
  baseName: string,
  session: StoredSession,
): Promise<void> {
  const context = page.context();
  const template = sessionCookies(await context.cookies())[0];
  if (template === undefined) throw new Error("no session cookie to replace");
  const value =
    COOKIE_PREFIX + Buffer.from(JSON.stringify(session)).toString("base64url");
  await context.clearCookies({ name: /^sb-.+-auth-token(\.\d+)?$/ });
  await context.addCookies([{ ...template, name: baseName, value }]);
}

async function sessionOf(page: Page) {
  return readSession(await page.context().cookies());
}

const PAST = 1_000_000_000; // 2001: long expired, no clock needed

// ---------------------------------------------------------------------------

test.describe("signed-out visitors", () => {
  test.use({ storageState: SIGNED_OUT });

  test("AUTH-FR-06, AUTH-FL-03-AC-1, AC-3: a signed-out request for /dashboard is answered with a redirect to /login and no dashboard markup", async ({
    request,
  }) => {
    const response = await request.get("/dashboard", { maxRedirects: 0 });

    expect([302, 303, 307, 308]).toContain(response.status());
    expect(
      new URL(response.headers().location ?? "", AUTH_BASE_URL).pathname,
    ).toBe("/login");
    const body = await response.text();
    expect(body).not.toContain(copy.emptyTitle);
    expect(body).not.toContain('id="main-content"');
    expect(body).not.toContain(copy.logOut);
  });

  test("AUTH-FL-03-AC-1: in the browser /dashboard ends on the login form and no document served on the way contains dashboard content", async ({
    page,
  }) => {
    const documents: string[] = [];
    page.on("response", async (response) => {
      if (response.request().resourceType() === "document") {
        documents.push(await response.text().catch(() => ""));
      }
    });

    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/login$/);
    await expect(heading1(page)).toHaveText(loginCopy.title);
    await expect.poll(() => documents.length).toBeGreaterThan(0);
    for (const html of documents) {
      expect(html).not.toContain(copy.emptyTitle);
      expect(html).not.toContain('id="main-content"');
    }
  });

  test("AUTH-FL-03-AC-1: a signed-out request for a /dashboard sub-path is redirected too", async ({
    request,
  }) => {
    const response = await request.get("/dashboard/anything", {
      maxRedirects: 0,
    });

    // Either the guard redirects or the route does not exist; never content.
    const body = await response.text();
    expect(body).not.toContain(copy.emptyTitle);
    expect(response.status()).not.toBe(200);
  });
});

test.describe("invalid, tampered and expired cookies", () => {
  test.use({ storageState: SIGNED_OUT });

  test("AUTH-FL-03-AC-5, AC-7: a cookie that is not a session redirects to /login with no 500 and no dashboard content", async ({
    page,
    context,
    worker,
  }) => {
    const { baseName } = readSessionFromState(worker.statePath);
    await context.addCookies([
      {
        name: baseName,
        value: `${COOKIE_PREFIX}this-is-not-json`,
        url: AUTH_BASE_URL,
        httpOnly: true,
      },
    ]);
    const serverErrors = collectServerErrors(page);

    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/login$/);
    await expect(heading1(page)).toHaveText(loginCopy.title);
    expect(serverErrors()).toEqual([]);
  });

  test("AUTH-FL-03-AC-5, AC-7: a session cookie whose access token signature was altered redirects to /login with no 500", async ({
    page,
    context,
    worker,
  }) => {
    const { baseName, session } = readSessionFromState(worker.statePath);
    const [header, payload, signature] = session.access_token.split(".");
    const forged = `${header}.${payload}.${signature?.split("").reverse().join("")}`;
    await context.addCookies([
      {
        name: baseName,
        value:
          COOKIE_PREFIX +
          Buffer.from(
            JSON.stringify({ ...session, access_token: forged }),
          ).toString("base64url"),
        url: AUTH_BASE_URL,
        httpOnly: true,
      },
    ]);
    const serverErrors = collectServerErrors(page);

    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/login$/);
    await expect(heading1(page)).toHaveText(loginCopy.title);
    expect(serverErrors()).toEqual([]);
  });

  test("AUTH-FL-03-AC-5: an expired session whose refresh token is rejected redirects to /login with no 500", async ({
    page,
  }) => {
    await signInNewUser(page);
    const { baseName, session } = await sessionOf(page);
    await writeSession(page, baseName, {
      ...session,
      expires_at: PAST,
      refresh_token: "not-a-real-refresh-token",
    });
    const serverErrors = collectServerErrors(page);

    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/login$/);
    await expect(heading1(page)).toHaveText(loginCopy.title);
    expect(serverErrors()).toEqual([]);
  });

  test("AUTH-NFR-02, AUTH-FL-03-AC-5: an expired access token with a valid refresh token is renewed silently and the dashboard shows", async ({
    page,
  }) => {
    const user = await signInNewUser(page);
    const before = await sessionOf(page);
    await writeSession(page, before.baseName, {
      ...before.session,
      expires_at: PAST,
    });

    await page.goto("/dashboard");

    await expect(heading1(page)).toHaveText(copy.title);
    await expect(topBar(page)).toContainText(user.companyName);
    const after = await sessionOf(page);
    expect(after.session.access_token).not.toBe(before.session.access_token);
    expect(after.session.expires_at).toBeGreaterThan(PAST);
  });
});

/** Reads the worker's saved session cookie (a file, not the browser). */
function readSessionFromState(statePath: string) {
  const state = JSON.parse(readFileSync(statePath, "utf8")) as {
    cookies: Cookie[];
  };
  return readSession(state.cookies);
}

test.describe("signed-in dashboard", () => {
  test("AUTH-FR-06, AUTH-FR-12, AUTH-FL-03-AC-2: shows the shell with the company name, the h1 Dashboard and the empty state", async ({
    page,
    worker,
  }) => {
    await page.goto("/dashboard");

    await expect(heading1(page)).toHaveText(copy.title);
    await expect(topBar(page)).toContainText(worker.user.companyName);
    await expect(
      page.getByRole("heading", { level: 2, name: copy.emptyTitle }),
    ).toBeVisible();
    await expect(page.getByText(copy.emptyDescription)).toBeVisible();
    await expect(
      topBar(page).getByRole("button", { name: copy.logOut }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: copy.title }).first(),
    ).toBeVisible();
  });

  test("AUTH-FL-03-AC-4: reloading keeps the session and the content", async ({
    page,
    worker,
  }) => {
    await page.goto("/dashboard");
    await page.reload();

    await expect(heading1(page)).toHaveText(copy.title);
    await expect(topBar(page)).toContainText(worker.user.companyName);
  });
});

test.describe("hostile data", () => {
  test.use({ storageState: SIGNED_OUT });

  test("AUTH-FL-01-AC-16: a hostile company name is rendered as text in the top bar, never as markup or script", async ({
    page,
  }) => {
    const hostile = `<img src=x onerror="window.__xss=1"><b>Acme</b>`;
    await signInNewUser(page, { companyName: hostile });

    await expect(topBar(page)).toContainText(hostile);
    await expect(topBar(page).locator("img, b")).toHaveCount(0);
    expect(
      await page.evaluate(() => (window as { __xss?: number }).__xss),
    ).toBeUndefined();
  });
});

test.describe("loading state", () => {
  test("AUTH-FL-03-AC-10: while the page is slow the skeleton shows inside the shell, with no page content and no sign-in form, and the page replaces it when ready", async ({
    page,
    worker,
  }) => {
    const release = await holdProfilesLock();
    let released = false;
    const releaseOnce = async () => {
      if (released) return;
      released = true;
      await release();
    };
    try {
      // "commit": the document is still streaming, so `load` has not fired.
      await page.goto("/dashboard", { waitUntil: "commit" });

      const skeleton = page.locator('[aria-busy="true"]');
      await expect(skeleton).toBeVisible();
      // The CSS delay (about 300 ms) has passed once the skeleton is opaque.
      await expect(skeleton).toHaveCSS("opacity", "1");
      await expect(topBar(page)).toContainText(worker.user.companyName);
      await expect(heading1(page)).toHaveCount(0);
      await expect(page.getByText(copy.emptyTitle)).toHaveCount(0);
      await expect(page.getByLabel(shared.emailLabel)).toHaveCount(0);
      await expect(page).toHaveURL(/\/dashboard$/);
    } finally {
      await releaseOnce();
    }

    await expect(heading1(page)).toHaveText(copy.title);
    await expect(page.getByText(copy.emptyTitle)).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  });
});

test.describe("signed-in visitors on /login and /signup", () => {
  const cases = [
    { path: "/login", id: "AUTH-FL-05-AC-1" },
    { path: "/signup", id: "AUTH-FL-05-AC-2" },
    {
      path: "/login?next=https://evil.example",
      id: "AUTH-FL-05-AC-3",
    },
    {
      path: "/signup?next=https://evil.example",
      id: "AUTH-FL-05-AC-3",
    },
  ];

  for (const { path, id } of cases) {
    test(`${id}, AC-4: ${path} lands on /dashboard on this origin, with no query string and no form shown`, async ({
      page,
      worker,
    }) => {
      const origins = new Set<string>();
      page.on("framenavigated", (frame) => {
        if (frame === page.mainFrame())
          origins.add(new URL(frame.url()).origin);
      });

      await page.goto(path);

      await expect(page).toHaveURL(`${AUTH_BASE_URL}/dashboard`);
      await expect(heading1(page)).toHaveText(copy.title);
      await expect(topBar(page)).toContainText(worker.user.companyName);
      expect([...origins]).toEqual([AUTH_BASE_URL]);
    });
  }

  test("AUTH-FL-05-AC-1: the redirect happens before any form is served (response is a redirect)", async ({
    request,
  }) => {
    const response = await request.get("/login", { maxRedirects: 0 });

    expect([302, 303, 307, 308]).toContain(response.status());
    expect(
      new URL(response.headers().location ?? "", AUTH_BASE_URL).pathname,
    ).toBe("/dashboard");
    // The title text may sit in the redirect payload; the form must not.
    expect(await response.text()).not.toContain("current-password");
  });
});

// Serial: the log entries carry no identifiers (AUTH-FL-03-AC-8), so each
// test counts the entries before and after its own request.
test.describe("broken account state", () => {
  test.use({ storageState: SIGNED_OUT });
  test.describe.configure({ mode: "serial" });

  const count = async (event: string) =>
    (await findLogEntries({ event }, AUTH_PORT)).length;

  test("AUTH-FL-03-AC-8, AUTH-FR-12: a user with no membership gets the error page, one logged event and no company or dashboard content", async ({
    page,
  }) => {
    const user = await signInNewUser(page);
    await deleteMembershipsOf(user.id);
    const before = await count("dashboard.no_membership");

    const response = await page.goto("/dashboard");

    expect(response?.status()).toBe(500);
    await expect(heading1(page)).toHaveText(ERROR_TITLE);
    await expect(page.getByText(copy.emptyTitle)).toHaveCount(0);
    await expect(page.getByText(user.companyName)).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect.poll(() => count("dashboard.no_membership")).toBe(before + 1);
    const lines = await findLogEntries(
      { event: "dashboard.no_membership" },
      AUTH_PORT,
    );
    expect(JSON.stringify(lines.at(-1))).not.toContain(user.email);
    expect(JSON.stringify(lines.at(-1))).not.toContain(user.id);
  });

  test("AUTH-FL-03-AC-8: a user with no profile gets the error page and no dashboard content", async ({
    page,
  }) => {
    const user = await signInNewUser(page);
    await deleteProfileAndTenantsOf(user.id);

    const response = await page.goto("/dashboard");

    expect(response?.status()).toBe(500);
    await expect(heading1(page)).toHaveText(ERROR_TITLE);
    await expect(page.getByText(copy.emptyTitle)).toHaveCount(0);
    await expect(page.getByText(user.companyName)).toHaveCount(0);
  });
});
