import type { Page, Request, Response, Route } from "@playwright/test";
import postgres from "postgres";

// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import {
  countUsersByEmail,
  createAuthTestUser,
  disposeUserByEmail,
} from "./helpers/auth-users";
import { expect, test } from "./helpers/fixtures";
import { resolveLocalSupabase } from "./helpers/local-supabase";
import { AUTH_PORT, readLogLines, findLogEntries } from "./helpers/server-log";
import { randomSuffix, uniqueEmail } from "../utils/ids";

// AUTH-T-40: secrets and internals never leave the server.
// AUTH-NFR-02 and AUTH-FL-06-AC-7 (the password is never logged, echoed or
// returned), AUTH-FR-05 and spec section 9 (Auth and database messages are
// never forwarded; only the fixed copy reaches the client). Pattern: the epic
// 002 leakage tests (PH-AC-11), plus the server log file of the `auth` server
// (architecture "Test mechanisms (epic 003)", item c).
//
// Every test uses its own unique sentinel password, so a scan of the whole
// server log or of every response is safe while other specs run in parallel.
// The password limit is 18 characters, so the sentinel is 17.

const FAULT_SIGN_UP = "signup-fail";
const FAULT_LOGIN = "login-fail";
const UNEXPECTED_EVENT = "action.unexpected_error";

/** Text of provider, driver or seam messages that must never reach a client. */
const FORBIDDEN_TEXT = [
  "Injected sign-up fault",
  "Injected login fault",
  "Supabase Auth",
  "Invalid login credentials",
  "User already registered",
  "user_already_exists",
  "invalid_credentials",
  "Database error saving new user",
  "unexpected_failure",
  "AuthApiError",
  "GoTrue",
  "violates",
  "SQLSTATE",
  "DATABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

function newSentinel(): string {
  return `Zz-${randomSuffix(7)}`;
}

const isServerAction = (request: Request) =>
  request.method() === "POST" && request.headers()["next-action"] !== undefined;

type Captured = { url: string; status: number; headers: string; body: string };

/**
 * Records every response the page receives (headers always, body when the
 * browser can read it; a redirect has none). `settled()` waits for the bodies.
 */
function captureResponses(page: Page) {
  const pending: Promise<Captured>[] = [];
  page.on("response", (response: Response) => {
    pending.push(
      (async () => {
        const headers = JSON.stringify(await response.allHeaders());
        let body = "";
        try {
          body = await response.text();
        } catch {
          // Redirects and aborted requests have no body to read.
        }
        return {
          url: response.url(),
          status: response.status(),
          headers,
          body,
        };
      })(),
    );
  });
  return { settled: () => Promise.all(pending) };
}

/** Makes the next Server Action requests on `path` carry the fault and the request id. */
async function injectFault(
  page: Page,
  path: string,
  fault: string,
  requestId: string,
): Promise<void> {
  await page.route(`**${path}`, async (route: Route) => {
    if (isServerAction(route.request())) {
      await route.continue({
        headers: {
          ...route.request().headers(),
          "x-fault": fault,
          "x-request-id": requestId,
        },
      });
    } else {
      await route.fallback();
    }
  });
}

async function fillLogin(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel(authCopy.shared.emailLabel).fill(email);
  await page
    .getByLabel(authCopy.shared.passwordLabel, { exact: true })
    .fill(password);
}

async function fillSignUp(
  page: Page,
  values: { email: string; password: string; firstName?: string },
): Promise<void> {
  const copy = authCopy.signUp;
  await page.getByLabel(copy.firstNameLabel).fill(values.firstName ?? "Ana");
  await page.getByLabel(copy.lastNameLabel).fill("Leakcheck");
  await page.getByLabel(authCopy.shared.emailLabel).fill(values.email);
  await page
    .getByLabel(authCopy.shared.passwordLabel, { exact: true })
    .fill(values.password);
  await page.getByLabel(copy.confirmPasswordLabel).fill(values.password);
  await page.getByLabel(copy.companyNameLabel).fill(`Leak ${randomSuffix(3)}`);
}

/** The form-level alert showing `message`. */
const alertWith = (page: Page, message: string) =>
  page.getByRole("alert").filter({ hasText: message });

/**
 * Waits for the wrapper's `action.unexpected_error` entry of this request id.
 * Entries are written in order to one stream, so once the last failure of a
 * test is in the file, everything logged before it is too: the scans below
 * cannot pass because the log was not flushed yet.
 */
async function waitForUnexpectedEntry(
  requestId: string,
  action: string,
): Promise<void> {
  await expect
    .poll(
      async () =>
        (
          await findLogEntries(
            { request_id: requestId, event: UNEXPECTED_EVENT, action },
            AUTH_PORT,
          )
        ).length,
    )
    .toBeGreaterThan(0);
}

async function expectAbsentFromLog(secrets: readonly string[]): Promise<void> {
  const lines = await readLogLines(AUTH_PORT);
  expect(lines.length, "the server log must not be empty").toBeGreaterThan(0);
  for (const secret of secrets) {
    expect(
      lines.filter((line) => line.includes(secret)),
      `a log line contains the password ${secret.slice(0, 5)}...`,
    ).toEqual([]);
  }
}

function expectAbsentFromResponses(
  responses: readonly Captured[],
  secrets: readonly string[],
): void {
  expect(
    responses.length,
    "the capture must have seen responses",
  ).toBeGreaterThan(0);
  for (const response of responses) {
    for (const secret of secrets) {
      expect(response.body, `body of ${response.url}`).not.toContain(secret);
      expect(response.headers, `headers of ${response.url}`).not.toContain(
        secret,
      );
    }
  }
}

function expectNoInternals(responses: readonly Captured[]): void {
  for (const response of responses) {
    for (const text of FORBIDDEN_TEXT) {
      expect(
        response.body,
        `body of ${response.url} has "${text}"`,
      ).not.toContain(text);
      expect(
        response.headers,
        `headers of ${response.url} have "${text}"`,
      ).not.toContain(text);
    }
  }
}

async function expectAbsentFromBrowserState(
  page: Page,
  secrets: readonly string[],
): Promise<void> {
  const html = await page.content();
  const cookies = JSON.stringify(await page.context().cookies());
  const storage = await page.evaluate(() =>
    JSON.stringify([
      Object.entries(localStorage),
      Object.entries(sessionStorage),
    ]),
  );
  for (const secret of secrets) {
    expect(html).not.toContain(secret);
    expect(cookies).not.toContain(secret);
    expect(storage).not.toContain(secret);
  }
}

const createdEmails: string[] = [];
const seededUsers: { dispose: () => Promise<void> }[] = [];

test.afterEach(async () => {
  for (const email of createdEmails.splice(0)) await disposeUserByEmail(email);
  for (const user of seededUsers.splice(0)) await user.dispose();
});

test.describe("AUTH-NFR-02, AUTH-FL-06-AC-7: the password never leaves the server", () => {
  test("AUTH-FL-06-AC-7: sign-up (success, duplicate email, injected failure) leaves the password out of every log line, response, header, cookie and page", async ({
    page,
  }) => {
    const password = newSentinel();
    const wrongPassword = newSentinel();
    const email = uniqueEmail("leak-signup");
    createdEmails.push(email);
    const requestId = `leak-signup-${randomSuffix(6)}`;
    await page.setExtraHTTPHeaders({ "x-request-id": requestId });
    const captured = captureResponses(page);

    // Success.
    await page.goto("/signup");
    await fillSignUp(page, { email, password });
    await page.getByRole("button", { name: authCopy.signUp.submit }).click();
    await page.waitForURL("**/dashboard");
    expect(await countUsersByEmail(email)).toBe(1);

    // Duplicate email, a different password the second time.
    await page.context().clearCookies();
    await page.goto("/signup");
    await fillSignUp(page, { email, password: wrongPassword });
    await page.getByRole("button", { name: authCopy.signUp.submit }).click();
    await expect(
      page.getByText(
        authCopy.signUp.errors.emailAlreadyRegistered.split(
          authCopy.signUp.loginLink,
        )[0]!,
      ),
    ).toBeVisible();

    // Injected server failure, last so its log entry marks the end.
    await injectFault(page, "/signup", FAULT_SIGN_UP, requestId);
    await fillSignUp(page, { email: uniqueEmail("leak-fault"), password });
    await page.getByRole("button", { name: authCopy.signUp.submit }).click();
    await expect(
      alertWith(page, authCopy.signUp.errors.serverFailure),
    ).toBeVisible();
    await waitForUnexpectedEntry(requestId, "auth.signUp");

    const responses = await captured.settled();
    expectAbsentFromResponses(responses, [password, wrongPassword]);
    expectNoInternals(responses);
    await expectAbsentFromBrowserState(page, [password, wrongPassword]);
    await expectAbsentFromLog([password, wrongPassword]);
  });

  test("AUTH-FL-06-AC-7: login (wrong password, unknown email, success, injected failure) leaves the password out of every log line, response, header, cookie and page", async ({
    page,
  }) => {
    const password = newSentinel();
    const wrongPassword = newSentinel();
    const user = await createAuthTestUser({ password });
    seededUsers.push(user);
    const requestId = `leak-login-${randomSuffix(6)}`;
    await page.setExtraHTTPHeaders({ "x-request-id": requestId });
    const captured = captureResponses(page);
    const submit = () =>
      page.getByRole("button", { name: authCopy.login.submit }).click();
    const rejected = alertWith(page, authCopy.login.errors.wrongCredentials);

    // Wrong password for a real user.
    await page.goto("/login");
    await fillLogin(page, user.email, wrongPassword);
    await submit();
    await expect(rejected).toBeVisible();

    // Unknown email.
    await fillLogin(page, uniqueEmail("leak-nobody"), wrongPassword);
    await submit();
    await expect(rejected).toBeVisible();

    // Injected server failure.
    await injectFault(page, "/login", FAULT_LOGIN, requestId);
    await fillLogin(page, user.email, password);
    await submit();
    await expect(
      alertWith(page, authCopy.login.errors.serverFailure),
    ).toBeVisible();
    await waitForUnexpectedEntry(requestId, "auth.login");
    await page.unroute("**/login");

    // Success, the final step.
    await fillLogin(page, user.email, password);
    await submit();
    await page.waitForURL("**/dashboard");
    await expect(
      page.getByRole("heading", { level: 1, name: authCopy.dashboard.title }),
    ).toBeVisible();

    const responses = await captured.settled();
    expectAbsentFromResponses(responses, [password, wrongPassword]);
    expectNoInternals(responses);
    await expectAbsentFromBrowserState(page, [password, wrongPassword]);
    await expectAbsentFromLog([password, wrongPassword]);
  });
});

test.describe("spec section 9: Auth and database messages are never forwarded", () => {
  test("AUTH-FR-05: a wrong password and a duplicate email show only the fixed copy, with no Auth error code or message in the payload", async ({
    page,
  }) => {
    const user = await createAuthTestUser();
    seededUsers.push(user);
    const captured = captureResponses(page);

    await page.goto("/login");
    await fillLogin(page, user.email, "wrong-Password-1");
    await page.getByRole("button", { name: authCopy.login.submit }).click();
    await expect(
      alertWith(page, authCopy.login.errors.wrongCredentials),
    ).toBeVisible();
    await page.goto("/signup");
    await fillSignUp(page, { email: user.email, password: "Another-Pw-1" });
    await page.getByRole("button", { name: authCopy.signUp.submit }).click();
    await expect(
      page.getByText(
        authCopy.signUp.errors.emailAlreadyRegistered.split(
          authCopy.signUp.loginLink,
        )[0]!,
      ),
    ).toBeVisible();

    expectNoInternals(await captured.settled());
  });

  test("spec 9: a real database failure inside the sign-up trigger shows only the fixed copy, leaves nothing behind and its text is in no response or log line", async ({
    page,
  }) => {
    // A failing trigger on `profiles` that fires only for this test's first
    // name, so parallel sign-ups are unaffected. Its message is the sentinel.
    const firstName = `Trig${randomSuffix(6)}`;
    const marker = `SqlLeak${randomSuffix(6)}`;
    const suffix = randomSuffix(5);
    const fn = `tmp_test_leak_fn_${suffix}`;
    const trigger = `tmp_test_leak_trg_${suffix}`;
    const sql = postgres(resolveLocalSupabase().databaseMigrationUrl, {
      max: 1,
      onnotice: () => {},
    });
    const email = uniqueEmail("leak-db");
    createdEmails.push(email);
    const password = newSentinel();
    const requestId = `leak-db-${randomSuffix(6)}`;
    await page.setExtraHTTPHeaders({ "x-request-id": requestId });
    const captured = captureResponses(page);

    try {
      await sql.unsafe(`
        create function public.${fn}() returns trigger language plpgsql as $$
        begin
          raise exception '${marker} relation public.profiles violates a check';
        end $$`);
      await sql.unsafe(`
        create trigger ${trigger} before insert on public.profiles
        for each row when (new.first_name = '${firstName}')
        execute function public.${fn}()`);

      await page.goto("/signup");
      await fillSignUp(page, { email, password, firstName });
      await page.getByRole("button", { name: authCopy.signUp.submit }).click();

      await expect(
        alertWith(page, authCopy.signUp.errors.serverFailure),
      ).toBeVisible();
      await waitForUnexpectedEntry(requestId, "auth.signUp");
    } finally {
      await sql.unsafe(`drop trigger if exists ${trigger} on public.profiles`);
      await sql.unsafe(`drop function if exists public.${fn}()`);
      await sql.end({ timeout: 5 });
    }

    // The failure was real (the trigger raised), and nothing was left behind.
    expect(await countUsersByEmail(email)).toBe(0);
    const responses = await captured.settled();
    expectNoInternals(responses);
    expectAbsentFromResponses(responses, [marker, password]);
    await expectAbsentFromBrowserState(page, [marker, password]);
    await expectAbsentFromLog([password]);
  });
});
