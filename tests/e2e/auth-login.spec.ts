import type { Page, Request, Route } from "@playwright/test";

// The public API (`@/modules/auth`) pulls in server-only code that Playwright
// cannot load, and `copy.ts` is a dependency-free constants file written to be
// shared with tests (AUTH-FR-14), so it is imported directly.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import { createAuthTestUser } from "./helpers/auth-users";
import { expect, test } from "./helpers/fixtures";
import { uniqueEmail } from "../utils/ids";

// E2E of the /login screen on the production build with real local Supabase
// (AUTH-T-30). Copy is asserted through the shared constants (AUTH-FR-14).
// Wireframes: specs/003-auth-memberships/wireframes.md section 2.

const { login: copy, shared } = authCopy;

const FAULT_LOGIN = "login-fail";

const seededUsers: { dispose: () => Promise<void> }[] = [];

test.afterEach(async () => {
  const seeded = seededUsers.splice(0);
  for (const user of seeded) await user.dispose();
});

async function seedUser() {
  const user = await createAuthTestUser();
  seededUsers.push(user);
  return user;
}

async function fillForm(
  page: Page,
  values: { email: string; password: string },
): Promise<void> {
  await page.getByLabel(shared.emailLabel).fill(values.email);
  await page
    .getByLabel(shared.passwordLabel, { exact: true })
    .fill(values.password);
}

const submitButton = (page: Page) =>
  page.getByRole("button", { name: copy.submit });

const passwordField = (page: Page) =>
  page.getByLabel(shared.passwordLabel, { exact: true });

/** A Server Action call is a POST that carries the `next-action` header. */
const isServerAction = (request: Request) =>
  request.method() === "POST" && request.headers()["next-action"] !== undefined;

/** Counts the Server Action requests the page sends from now on. */
function countServerActions(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (isServerAction(request)) count += 1;
  });
  return () => count;
}

/** Adds the login fault header to Server Action requests (mechanism a2). */
async function injectLoginFault(page: Page): Promise<void> {
  await page.route("**/login", async (route: Route) => {
    if (isServerAction(route.request())) {
      await route.continue({
        headers: { ...route.request().headers(), "x-fault": FAULT_LOGIN },
      });
    } else {
      await route.fallback();
    }
  });
}

/** The form-level alert showing `message`. */
const alertWith = (page: Page, message: string) =>
  page.getByRole("alert").filter({ hasText: message });

/** Submits and captures what a visitor can observe of a rejected login. */
async function observeRejection(page: Page, email: string, password: string) {
  await page.goto("/login");
  await fillForm(page, { email, password });
  await submitButton(page).click();
  const alert = alertWith(page, copy.errors.wrongCredentials);
  await expect(alert).toBeVisible();
  // Focus moves in the frame after the remount: wait for it, then read it.
  await expect(passwordField(page)).toBeFocused();
  return {
    text: await alert.innerText(),
    markup: await alert.evaluate((node) => node.outerHTML),
    focusedLabel: await page.evaluate(
      () => document.activeElement?.getAttribute("autocomplete") ?? null,
    ),
    emailValue: await page.getByLabel(shared.emailLabel).inputValue(),
    url: page.url(),
  };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
});

test.describe("login happy path", () => {
  test("AUTH-FL-02-AC-1, AUTH-NFR-02: a valid login lands on /dashboard and the session cookies are httpOnly, Secure, SameSite=Lax and unreadable by script", async ({
    page,
    context,
  }) => {
    const user = await seedUser();

    await fillForm(page, user);
    await submitButton(page).click();

    await page.waitForURL("**/dashboard");
    await expect(
      page.getByRole("heading", { level: 1, name: authCopy.dashboard.title }),
    ).toBeVisible();
    await expect(page.getByRole("banner")).toContainText(user.companyName);
    const cookies = await context.cookies();
    const session = cookies.filter(
      (cookie) =>
        cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"),
    );
    expect(session.length).toBeGreaterThan(0);
    for (const cookie of session) {
      expect(cookie.httpOnly).toBe(true);
      expect(cookie.secure).toBe(true);
      expect(cookie.sameSite).toBe("Lax");
      expect(cookie.path).toBe("/");
    }
    // PKCE code-verifier cookies, when present, are httpOnly too.
    const verifiers = cookies.filter((cookie) =>
      cookie.name.endsWith("-code-verifier"),
    );
    expect(verifiers.every((cookie) => cookie.httpOnly)).toBe(true);
    const scriptVisible = await page.evaluate(() => document.cookie);
    expect(scriptVisible).not.toContain("sb-");
  });

  test("AUTH-FL-02-AC-7: a mixed-case email with surrounding spaces logs in", async ({
    page,
  }) => {
    const user = await seedUser();

    await fillForm(page, {
      email: ` ${user.email.toUpperCase()} `,
      password: user.password,
    });
    await submitButton(page).click();

    await page.waitForURL("**/dashboard");
  });
});

test.describe("rejected credentials", () => {
  test("AUTH-FL-02-AC-2, AC-8: a wrong password shows the fixed alert, clears the password, keeps the email and focuses the password field", async ({
    page,
  }) => {
    const user = await seedUser();

    await fillForm(page, { email: user.email, password: "wrong-Password-1" });
    await submitButton(page).click();

    await expect(alertWith(page, copy.errors.wrongCredentials)).toBeVisible();
    await expect(passwordField(page)).toHaveValue("");
    await expect(passwordField(page)).toBeFocused();
    await expect(page.getByLabel(shared.emailLabel)).toHaveValue(user.email);
    await expect(page).toHaveURL(/\/login$/);
  });

  test("AUTH-FL-02-AC-8: a wrong password and an unknown email are indistinguishable in message, markup, focus target and kept values", async ({
    page,
  }) => {
    const user = await seedUser();
    const unknownEmail = uniqueEmail("nobody");

    const wrongPassword = await observeRejection(
      page,
      user.email,
      "wrong-Password-1",
    );
    const unknown = await observeRejection(
      page,
      unknownEmail,
      "wrong-Password-1",
    );

    expect(unknown.text).toBe(wrongPassword.text);
    expect(unknown.markup).toBe(wrongPassword.markup);
    expect(unknown.focusedLabel).toBe(wrongPassword.focusedLabel);
    expect(unknown.focusedLabel).toBe("current-password");
    expect(unknown.url).toBe(wrongPassword.url);
    expect(wrongPassword.emailValue).toBe(user.email);
    expect(unknown.emailValue).toBe(unknownEmail);
  });

  test("AUTH-FL-02-AC-2: after a rejection the same form logs in with the right password", async ({
    page,
  }) => {
    const user = await seedUser();
    await fillForm(page, { email: user.email, password: "wrong-Password-1" });
    await submitButton(page).click();
    await expect(alertWith(page, copy.errors.wrongCredentials)).toBeVisible();

    await passwordField(page).fill(user.password);
    await submitButton(page).click();

    await page.waitForURL("**/dashboard");
  });
});

test.describe("client validation", () => {
  test("AUTH-FL-02-AC-3: an empty submit shows the required errors beside the fields, focuses the email and sends nothing", async ({
    page,
  }) => {
    const serverActions = countServerActions(page);

    await submitButton(page).click();

    await expect(
      page.getByText(shared.emailRequired, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.passwordRequired, { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel(shared.emailLabel)).toBeFocused();
    expect(serverActions()).toBe(0);
  });

  test("AUTH-FL-02-AC-3: an invalid email format is rejected in the browser and nothing is sent", async ({
    page,
  }) => {
    const serverActions = countServerActions(page);

    await fillForm(page, { email: "not-an-email", password: "whatever" });
    await submitButton(page).click();

    await expect(
      page.getByText(shared.emailInvalid, { exact: true }),
    ).toBeVisible();
    expect(serverActions()).toBe(0);
  });
});

test.describe("failures", () => {
  test("AUTH-FL-02-AC-9: a network failure shows the network copy, keeps the email and clears the password", async ({
    page,
  }) => {
    const user = await seedUser();
    await page.route("**/login", async (route) => {
      if (isServerAction(route.request())) await route.abort("failed");
      else await route.fallback();
    });

    await fillForm(page, user);
    await submitButton(page).click();

    await expect(alertWith(page, shared.networkFailure)).toBeVisible();
    await expect(
      page.getByText(copy.errors.serverFailure, { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText(copy.errors.wrongCredentials, { exact: true }),
    ).toHaveCount(0);
    await expect(passwordField(page)).toHaveValue("");
    await expect(passwordField(page)).toBeFocused();
    await expect(page.getByLabel(shared.emailLabel)).toHaveValue(user.email);
  });

  test("AUTH-FL-02-AC-2, AUTH-FL-06-AC-6: a server failure shows the server copy (not the credentials copy), keeps the email, and a retry then succeeds", async ({
    page,
  }) => {
    const user = await seedUser();
    await injectLoginFault(page);

    await fillForm(page, user);
    await submitButton(page).click();

    await expect(alertWith(page, copy.errors.serverFailure)).toBeVisible();
    await expect(
      page.getByText(copy.errors.wrongCredentials, { exact: true }),
    ).toHaveCount(0);
    await expect(passwordField(page)).toHaveValue("");
    await expect(passwordField(page)).toBeFocused();
    await expect(page.getByLabel(shared.emailLabel)).toHaveValue(user.email);
    await expect(page).toHaveURL(/\/login$/);

    // The fault is removed: the same form now succeeds.
    await page.unroute("**/login");
    await passwordField(page).fill(user.password);
    await submitButton(page).click();

    await page.waitForURL("**/dashboard");
  });
});

test.describe("navigation", () => {
  test("AUTH-FL-02-AC-10: the link under the form leads to /signup", async ({
    page,
  }) => {
    await page.getByRole("link", { name: copy.signUpLink }).click();

    await expect(page).toHaveURL(/\/signup$/);
  });
});
