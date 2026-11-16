import type { Page } from "@playwright/test";

// `copy.ts` is a dependency-free constants file written to be shared with
// tests (AUTH-FR-14); the public API pulls in server-only code.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import {
  createAuthTestUser,
  holdProfilesLock,
  type AuthTestUser,
} from "./helpers/auth-users";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";

// The /dashboard loading skeleton, checked while the page is held slow
// (AUTH-T-49).
//
// Why a separate file and project: `holdProfilesLock()` takes a table-wide lock
// on `public.profiles`, which stalls every other worker's dashboard load. These
// tests therefore run in the `auth-slow` Playwright project, which starts only
// after the whole `auth` project has finished (`dependencies`), and all of them
// live in this one file, so they run in one worker, one after the other. Do not
// call `holdProfilesLock()` from any other spec.

// fullyParallel is on globally; serial keeps both lock holders in one worker.
test.describe.configure({ mode: "serial" });

const { dashboard: copy, login, shared } = authCopy;

const heading1 = (page: Page) => page.getByRole("heading", { level: 1 });
const topBar = (page: Page) => page.getByRole("banner");

const seeded: { dispose: () => Promise<void> }[] = [];

test.afterEach(async () => {
  for (const user of seeded.splice(0)) await user.dispose();
});

/** A throwaway user of this test only; signs in through the real form. */
async function signInNewUser(page: Page): Promise<AuthTestUser> {
  const user = await createAuthTestUser();
  seeded.push(user);
  await page.goto("/login");
  await page.getByLabel(shared.emailLabel).fill(user.email);
  await page
    .getByLabel(shared.passwordLabel, { exact: true })
    .fill(user.password);
  await page.getByRole("button", { name: login.submit }).click();
  await page.waitForURL("**/dashboard");
  return user;
}

test.describe("loading state", () => {
  test("AUTH-FL-03-AC-10: while the page is slow the skeleton shows inside the shell, with no page content and no sign-in form, and the page replaces it when ready", async ({
    page,
  }) => {
    const user = await signInNewUser(page);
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
      await expect(topBar(page)).toContainText(user.companyName);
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

  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`axe in ${colorScheme} mode`, () => {
      test.use({ colorScheme });

      test("AUTH-NFR-04, AUTH-FL-06-AC-2: the /dashboard loading skeleton has no axe violations", async ({
        page,
      }) => {
        await signInNewUser(page);
        const release = await holdProfilesLock();
        try {
          await page.goto("/dashboard", { waitUntil: "commit" });
          const skeleton = page.locator('[aria-busy="true"]');
          await expect(skeleton).toBeVisible();
          await expect(skeleton).toHaveCSS("opacity", "1");

          await expectNoAxeViolations(page);
        } finally {
          await release();
        }
      });
    });
  }
});
