import type { Browser, Page, Request, Route } from "@playwright/test";

// `copy.ts` is a dependency-free constants file written to be shared with
// tests (AUTH-FR-14); the public API pulls in server-only code.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import { createAuthTestUser, type AuthTestUser } from "./helpers/auth-users";
import { expect, test } from "./helpers/fixtures";
import { AUTH_PORT } from "./helpers/server-log";

// E2E of sign-out on the production build with real local Supabase
// (AUTH-T-37). Requirement: AUTH-FR-07. Criteria: AUTH-FL-04-AC-1 to AC-7,
// AUTH-FL-03-AC-4, plus the `forbidden` path of the button (session already
// gone: it goes to /login with router.replace).
// Wireframes: specs/003-auth-memberships/wireframes.md section 3.

const { dashboard: copy, login: loginCopy, shared } = authCopy;

const AUTH_BASE_URL = `http://localhost:${AUTH_PORT}`;
const FAULT_SIGN_OUT = "signout-fail";
const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

// Every test signs in its own user through the real /login screen.
test.use({ storageState: { cookies: [], origins: [] } });

const seeded: { dispose: () => Promise<void> }[] = [];

test.afterEach(async () => {
  for (const user of seeded.splice(0)) await user.dispose();
});

async function newUser(): Promise<AuthTestUser> {
  const user = await createAuthTestUser();
  seeded.push(user);
  return user;
}

async function signInOn(page: Page, user: AuthTestUser): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(shared.emailLabel).fill(user.email);
  await page
    .getByLabel(shared.passwordLabel, { exact: true })
    .fill(user.password);
  await page.getByRole("button", { name: loginCopy.submit }).click();
  await page.waitForURL("**/dashboard");
}

/** A second, independent browser (own cookies) signed in as `user`. */
async function secondBrowserSession(browser: Browser, user: AuthTestUser) {
  const context = await browser.newContext({ baseURL: AUTH_BASE_URL });
  const page = await context.newPage();
  await signInOn(page, user);
  return { context, page };
}

const heading1 = (page: Page) => page.getByRole("heading", { level: 1 });
const logOut = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: copy.logOut });

async function sessionCookieNames(page: Page): Promise<string[]> {
  return (await page.context().cookies())
    .map((cookie) => cookie.name)
    .filter((name) => SESSION_COOKIE.test(name));
}

/** A Server Action call is a POST that carries the `next-action` header. */
const isServerAction = (request: Request) =>
  request.method() === "POST" && request.headers()["next-action"] !== undefined;

/** Adds the sign-out fault header to Server Action requests (mechanism a2). */
async function injectSignOutFault(page: Page): Promise<void> {
  await page.route("**/dashboard", async (route: Route) => {
    if (isServerAction(route.request())) {
      await route.continue({
        headers: { ...route.request().headers(), "x-fault": FAULT_SIGN_OUT },
      });
    } else {
      await route.fallback();
    }
  });
}

async function expectOnLogin(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login$/);
  await expect(heading1(page)).toHaveText(loginCopy.title);
}

test.describe("successful sign-out", () => {
  test("AUTH-FL-04-AC-1, AC-6: Log out lands on /login and the Auth cookies are removed", async ({
    page,
  }) => {
    await signInOn(page, await newUser());
    expect((await sessionCookieNames(page)).length).toBeGreaterThan(0);

    await logOut(page).click();

    await expectOnLogin(page);
    expect(await sessionCookieNames(page)).toEqual([]);
  });

  test("AUTH-FL-04-AC-1: after sign-out the login form is shown (the user is no longer redirected to the dashboard)", async ({
    page,
  }) => {
    await signInOn(page, await newUser());

    await logOut(page).click();
    await expectOnLogin(page);
    await page.goto("/login");

    await expectOnLogin(page);
    await expect(page.getByLabel(shared.emailLabel)).toBeVisible();
  });

  test("AUTH-FL-04-AC-2: opening /dashboard after sign-out redirects to /login with no dashboard content", async ({
    page,
  }) => {
    await signInOn(page, await newUser());
    await logOut(page).click();
    await expectOnLogin(page);

    await page.goto("/dashboard");

    await expectOnLogin(page);
    await expect(page.getByText(copy.emptyTitle)).toHaveCount(0);
  });

  test("AUTH-FL-04-AC-2: browser Back after sign-out does not show the dashboard", async ({
    page,
  }) => {
    await signInOn(page, await newUser());
    await logOut(page).click();
    await expectOnLogin(page);

    await page.goBack();

    await expectOnLogin(page);
    await expect(page.getByText(copy.emptyTitle)).toHaveCount(0);
    await expect(logOut(page)).toHaveCount(0);
  });
});

test.describe("double activation", () => {
  test("AUTH-FL-04-AC-3, AC-5: a double-click sends exactly one sign-out request and lands on /login", async ({
    page,
  }) => {
    await signInOn(page, await newUser());
    const sent: string[] = [];
    page.on("request", (request) => {
      if (isServerAction(request)) sent.push(request.url());
    });

    await logOut(page).dblclick();

    await expectOnLogin(page);
    expect(sent).toHaveLength(1);
  });
});

test.describe("sessions of the same user", () => {
  test("AUTH-FL-03-AC-4, AC-1: signing out in tab 1 makes a reload of tab 2 (same browser) redirect to /login", async ({
    page,
    context,
  }) => {
    await signInOn(page, await newUser());
    const tab2 = await context.newPage();
    await tab2.goto("/dashboard");
    await expect(heading1(tab2)).toHaveText(copy.title);

    await logOut(page).click();
    await expectOnLogin(page);
    await tab2.reload();

    await expectOnLogin(tab2);
    await expect(tab2.getByText(copy.emptyTitle)).toHaveCount(0);
  });

  test("AUTH-FL-04-AC-7: signing out in one browser leaves the same user signed in in a second browser", async ({
    page,
    browser,
  }) => {
    const user = await newUser();
    await signInOn(page, user);
    const other = await secondBrowserSession(browser, user);
    try {
      await logOut(page).click();
      await expectOnLogin(page);

      await other.page.reload();

      await expect(other.page).toHaveURL(/\/dashboard$/);
      await expect(heading1(other.page)).toHaveText(copy.title);
      expect((await sessionCookieNames(other.page)).length).toBeGreaterThan(0);
    } finally {
      await other.context.close();
    }
  });

  test("AUTH-FR-07: Log out in a tab whose session is already gone (signed out in another tab) goes to /login", async ({
    page,
    context,
  }) => {
    await signInOn(page, await newUser());
    const tab2 = await context.newPage();
    await tab2.goto("/dashboard");
    await expect(logOut(tab2)).toBeVisible();
    await logOut(page).click();
    await expectOnLogin(page);

    await logOut(tab2).click();

    await expectOnLogin(tab2);
    await expect(tab2.getByText(copy.signOutError.message)).toHaveCount(0);
  });

  test("AUTH-FR-07: the forbidden result replaces the history entry, so Back does not return to the dashboard", async ({
    page,
    context,
  }) => {
    await signInOn(page, await newUser());
    const tab2 = await context.newPage();
    await tab2.goto("/dashboard");
    await logOut(page).click();
    await expectOnLogin(page);

    await logOut(tab2).click();
    await expectOnLogin(tab2);
    await tab2.goBack();

    await expect(tab2.getByText(copy.emptyTitle)).toHaveCount(0);
    await expect(tab2).not.toHaveURL(/\/dashboard$/);
  });
});

test.describe("failed sign-out", () => {
  test("AUTH-FL-04-AC-4: a failure keeps the user on the dashboard with the error toast, and the Log out button retries", async ({
    page,
  }) => {
    await signInOn(page, await newUser());
    await injectSignOutFault(page);

    await logOut(page).click();

    await expect(page.getByText(copy.signOutError.message)).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(heading1(page)).toHaveText(copy.title);
    await expect(logOut(page)).toBeEnabled();
    expect((await sessionCookieNames(page)).length).toBeGreaterThan(0);

    // The fault is removed: the same button now signs out.
    await page.unroute("**/dashboard");
    await logOut(page).click();

    await expectOnLogin(page);
    expect(await sessionCookieNames(page)).toEqual([]);
  });

  test("AUTH-FL-04-AC-4: the toast action Try again retries the sign-out", async ({
    page,
  }) => {
    await signInOn(page, await newUser());
    await injectSignOutFault(page);
    await logOut(page).click();
    await expect(page.getByText(copy.signOutError.message)).toBeVisible();
    await page.unroute("**/dashboard");

    await page.getByRole("button", { name: copy.signOutError.action }).click();

    await expectOnLogin(page);
  });

  test("AUTH-FL-04-AC-4: when the request itself fails the network copy is shown and the user stays signed in", async ({
    page,
  }) => {
    await signInOn(page, await newUser());
    await page.route("**/dashboard", async (route) => {
      if (isServerAction(route.request())) await route.abort();
      else await route.fallback();
    });

    await logOut(page).click();

    await expect(page.getByText(shared.networkFailure)).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect((await sessionCookieNames(page)).length).toBeGreaterThan(0);
  });
});
