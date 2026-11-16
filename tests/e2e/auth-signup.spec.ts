import type { Page, Request, Route } from "@playwright/test";

// The public API (`@/modules/auth`) pulls in server-only code that Playwright
// cannot load, and `copy.ts` is a dependency-free constants file written to be
// shared with tests (AUTH-FR-14), so it is imported directly.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import {
  countUsersByEmail,
  createAuthTestUser,
  disposeUserByEmail,
} from "./helpers/auth-users";
import { expect, test } from "./helpers/fixtures";
import { newId, randomSuffix, uniqueEmail } from "../utils/ids";

// E2E of the /signup screen on the production build with real local Supabase
// (AUTH-T-27). Copy is asserted through the shared constants (AUTH-FR-14).
// Wireframes: specs/003-auth-memberships/wireframes.md section 1.

const { signUp: copy, shared } = authCopy;

const FAULT_SIGN_UP = "signup-fail";

type Values = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  companyName: string;
};

const createdEmails: string[] = [];
const seededUsers: { dispose: () => Promise<void> }[] = [];

function validValues(overrides: Partial<Values> = {}): Values {
  const password = `Pw-${randomSuffix(4)}-${newId().slice(0, 4)}`;
  const email = overrides.email ?? uniqueEmail("signup");
  // Every email a test submits is cleaned up afterwards, even when the test
  // expects the sign-up to fail (the cleanup is a no-op then).
  createdEmails.push(email);
  return {
    firstName: "Ana",
    lastName: "García-O'Neil",
    email,
    password,
    confirmPassword: password,
    companyName: `Acme ${randomSuffix(3)}`,
    ...overrides,
  };
}

test.afterEach(async () => {
  const emails = createdEmails.splice(0);
  const seeded = seededUsers.splice(0);
  for (const email of emails) await disposeUserByEmail(email);
  for (const user of seeded) await user.dispose();
});

async function fillForm(page: Page, values: Values): Promise<void> {
  await page.getByLabel(copy.firstNameLabel).fill(values.firstName);
  await page.getByLabel(copy.lastNameLabel).fill(values.lastName);
  await page.getByLabel(shared.emailLabel).fill(values.email);
  await page
    .getByLabel(shared.passwordLabel, { exact: true })
    .fill(values.password);
  await page.getByLabel(copy.confirmPasswordLabel).fill(values.confirmPassword);
  await page.getByLabel(copy.companyNameLabel).fill(values.companyName);
}

/** The email-exists error beside the email field (its "Log in" part is a link). */
const emailExistsError = (page: Page) =>
  page.getByText(copy.errors.emailAlreadyRegistered.split(copy.loginLink)[0]!);

const submitButton = (page: Page) =>
  page.getByRole("button", { name: copy.submit });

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

/** Adds the sign-up fault header to Server Action requests (mechanism a2). */
async function injectSignUpFault(page: Page): Promise<void> {
  await page.route("**/signup", async (route: Route) => {
    if (isServerAction(route.request())) {
      await route.continue({
        headers: { ...route.request().headers(), "x-fault": FAULT_SIGN_UP },
      });
    } else {
      await route.fallback();
    }
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/signup");
});

test.describe("sign-up happy path", () => {
  test("AUTH-FL-01-AC-1, AC-2: a valid sign-up lands on /dashboard with an httpOnly session cookie", async ({
    page,
    context,
  }) => {
    const values = validValues();

    await fillForm(page, values);
    await submitButton(page).click();

    await page.waitForURL("**/dashboard");
    await expect(
      page.getByRole("heading", { level: 1, name: authCopy.dashboard.title }),
    ).toBeVisible();
    await expect(page.getByRole("banner")).toContainText(values.companyName);
    const cookies = await context.cookies();
    const session = cookies.filter((cookie) => cookie.name.startsWith("sb-"));
    expect(session.length).toBeGreaterThan(0);
    expect(session.every((cookie) => cookie.httpOnly)).toBe(true);
    expect(await countUsersByEmail(values.email)).toBe(1);
  });
});

test.describe("client validation", () => {
  test("AUTH-FL-01-AC-3, AC-4: an empty submit shows each required error beside its field and sends nothing", async ({
    page,
  }) => {
    const serverActions = countServerActions(page);

    await submitButton(page).click();

    for (const message of [
      copy.errors.firstNameRequired,
      copy.errors.lastNameRequired,
      shared.emailRequired,
      copy.errors.passwordRequired,
      copy.errors.confirmPasswordRequired,
      copy.errors.companyNameRequired,
    ]) {
      await expect(page.getByText(message, { exact: true })).toBeVisible();
    }
    await expect(page.getByLabel(copy.firstNameLabel)).toBeFocused();
    expect(serverActions()).toBe(0);
  });

  test("AUTH-FL-01-AC-5: whitespace-only values count as empty", async ({
    page,
  }) => {
    const serverActions = countServerActions(page);
    await fillForm(
      page,
      validValues({ firstName: "   ", lastName: "  ", companyName: "   " }),
    );

    await submitButton(page).click();

    await expect(
      page.getByText(copy.errors.firstNameRequired, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.lastNameRequired, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.companyNameRequired, { exact: true }),
    ).toBeVisible();
    expect(serverActions()).toBe(0);
  });

  test("AUTH-FL-01-AC-3: format errors (email, short password, mismatch, short company) show beside their fields and send nothing", async ({
    page,
  }) => {
    const serverActions = countServerActions(page);
    await fillForm(
      page,
      validValues({
        email: "not-an-email",
        password: "1234567",
        confirmPassword: "different",
        companyName: "A",
      }),
    );

    await submitButton(page).click();

    await expect(
      page.getByText(shared.emailInvalid, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.passwordTooShort, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.confirmPasswordMismatch, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.companyNameLength, { exact: true }),
    ).toBeVisible();
    expect(serverActions()).toBe(0);
  });

  test("AUTH-FL-01-AC-18: over-limit values are rejected in the browser and nothing is sent", async ({
    page,
  }) => {
    const serverActions = countServerActions(page);
    const tooLongPassword = "p".repeat(19);
    await fillForm(
      page,
      validValues({
        firstName: "a".repeat(101),
        lastName: "b".repeat(101),
        email: `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(58)}.com`,
        password: tooLongPassword,
        confirmPassword: tooLongPassword,
        companyName: "c".repeat(101),
      }),
    );

    await submitButton(page).click();

    // First and last name share the same message: one under each field.
    expect(copy.errors.firstNameTooLong).toBe(copy.errors.lastNameTooLong);
    await expect(
      page.getByText(copy.errors.firstNameTooLong, { exact: true }),
    ).toHaveCount(2);
    await expect(
      page.getByText(shared.emailTooLong, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.passwordTooLong, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(copy.errors.companyNameLength, { exact: true }),
    ).toBeVisible();
    expect(serverActions()).toBe(0);
  });

  test("AUTH-FL-01-AC-18: values exactly at the limits are accepted", async ({
    page,
  }) => {
    const atLimitPassword = "😀".repeat(18);
    const values = validValues({
      firstName: "a".repeat(100),
      lastName: "b".repeat(100),
      email: `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}.com`,
      password: atLimitPassword,
      confirmPassword: atLimitPassword,
      companyName: "c".repeat(100),
    });
    expect(values.email).toHaveLength(254);

    await fillForm(page, values);
    await submitButton(page).click();

    await page.waitForURL("**/dashboard");
    expect(await countUsersByEmail(values.email)).toBe(1);
  });
});

test.describe("duplicate email", () => {
  test("AUTH-FL-01-AC-7: an already registered email shows the field error with a link to /login and creates nothing new", async ({
    page,
  }) => {
    const existing = await createAuthTestUser();
    seededUsers.push(existing);
    await fillForm(page, validValues({ email: existing.email }));

    await submitButton(page).click();

    const emailField = page.getByLabel(shared.emailLabel);
    await expect(emailField).toHaveAttribute("aria-invalid", "true");
    await expect(
      emailExistsError(page).getByRole("link", { name: copy.loginLink }),
    ).toHaveAttribute("href", "/login");
    await expect(page).toHaveURL(/\/signup$/);
    expect(await countUsersByEmail(existing.email)).toBe(1);
  });

  test("AUTH-FL-01-AC-9: after the email error the passwords are cleared and the other values are kept", async ({
    page,
  }) => {
    const existing = await createAuthTestUser();
    seededUsers.push(existing);
    const values = validValues({ email: existing.email });
    await fillForm(page, values);

    await submitButton(page).click();

    await expect(page.getByLabel(shared.emailLabel)).toBeFocused();
    await expect(
      page.getByLabel(shared.passwordLabel, { exact: true }),
    ).toHaveValue("");
    await expect(page.getByLabel(copy.confirmPasswordLabel)).toHaveValue("");
    await expect(page.getByLabel(copy.firstNameLabel)).toHaveValue(
      values.firstName,
    );
    await expect(page.getByLabel(copy.companyNameLabel)).toHaveValue(
      values.companyName,
    );
  });

  test("AUTH-FL-01-AC-13: the same email in another case and with surrounding spaces is a duplicate too", async ({
    page,
  }) => {
    const existing = await createAuthTestUser();
    seededUsers.push(existing);
    await fillForm(
      page,
      validValues({ email: ` ${existing.email.toUpperCase()} ` }),
    );

    await submitButton(page).click();

    await expect(
      emailExistsError(page).getByRole("link", { name: copy.loginLink }),
    ).toBeVisible();
    await expect(page.getByLabel(shared.emailLabel)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(await countUsersByEmail(existing.email)).toBe(1);
  });
});

test.describe("submit behavior and failures", () => {
  test("AUTH-FL-01-AC-10: a double click sends one request and creates one account", async ({
    page,
  }) => {
    const serverActions = countServerActions(page);
    const values = validValues();
    // Hold the first request so the second click happens while it is in flight.
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/signup", async (route) => {
      if (isServerAction(route.request())) await released;
      await route.fallback();
    });
    await fillForm(page, values);

    await submitButton(page).dblclick();
    await expect(
      page.getByRole("button", { name: copy.submitting }),
    ).toBeVisible();
    release();

    await page.waitForURL("**/dashboard");
    expect(serverActions()).toBe(1);
    expect(await countUsersByEmail(values.email)).toBe(1);
  });

  test("AUTH-FL-01-AC-12, AUTH-FL-06-AC-6: a server failure shows the form-level alert with focus, empty passwords and kept values, and a retry then succeeds", async ({
    page,
  }) => {
    const values = validValues();
    await injectSignUpFault(page);
    await fillForm(page, values);

    await submitButton(page).click();

    const alert = page.getByRole("alert").filter({
      hasText: copy.errors.serverFailure,
    });
    await expect(alert).toBeVisible();
    await expect(alert).toBeFocused();
    await expect(
      page.getByLabel(shared.passwordLabel, { exact: true }),
    ).toHaveValue("");
    await expect(page.getByLabel(copy.confirmPasswordLabel)).toHaveValue("");
    await expect(page.getByLabel(copy.firstNameLabel)).toHaveValue(
      values.firstName,
    );
    await expect(page.getByLabel(copy.lastNameLabel)).toHaveValue(
      values.lastName,
    );
    await expect(page.getByLabel(shared.emailLabel)).toHaveValue(values.email);
    await expect(page.getByLabel(copy.companyNameLabel)).toHaveValue(
      values.companyName,
    );
    expect(await countUsersByEmail(values.email)).toBe(0);

    // The fault is removed: the same form now succeeds.
    await page.unroute("**/signup");
    await page
      .getByLabel(shared.passwordLabel, { exact: true })
      .fill(values.password);
    await page.getByLabel(copy.confirmPasswordLabel).fill(values.password);
    await submitButton(page).click();

    await page.waitForURL("**/dashboard");
    expect(await countUsersByEmail(values.email)).toBe(1);
  });

  test("AUTH-FL-01-AC-20: a network failure shows the network copy, not the server copy", async ({
    page,
  }) => {
    const values = validValues();
    await page.route("**/signup", async (route) => {
      if (isServerAction(route.request())) await route.abort("failed");
      else await route.fallback();
    });
    await fillForm(page, values);

    await submitButton(page).click();

    const alert = page.getByRole("alert").filter({
      hasText: shared.networkFailure,
    });
    await expect(alert).toBeVisible();
    await expect(
      page.getByText(copy.errors.serverFailure, { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByLabel(shared.passwordLabel, { exact: true }),
    ).toHaveValue("");
    expect(await countUsersByEmail(values.email)).toBe(0);
  });
});

test.describe("navigation", () => {
  test("AUTH-FL-01-AC-21: the link under the form leads to /login", async ({
    page,
  }) => {
    await page.getByRole("link", { name: copy.loginLink }).click();

    await expect(page).toHaveURL(/\/login$/);
  });
});
