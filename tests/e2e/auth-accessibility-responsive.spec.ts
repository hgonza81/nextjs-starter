import type { Page, Route } from "@playwright/test";

// `copy.ts` is a dependency-free constants file written to be shared with
// tests (AUTH-FR-14); the public API pulls in server-only code.
// eslint-disable-next-line no-restricted-imports
import { authCopy } from "../../src/modules/auth/copy";
import { expectNoAxeViolations } from "./helpers/axe";
import {
  createAuthTestUser,
  holdProfilesLock,
  type AuthTestUser,
} from "./helpers/auth-users";
import { expect, test } from "./helpers/fixtures";

// Cross-cutting accessibility and responsive checks of the three auth screens
// (AUTH-T-38): AUTH-NFR-04, AUTH-NFR-05, AUTH-FR-14 and AUTH-FL-06-AC-1 to
// AC-6 (numbering of flows.md section 6: AC-1 keyboard, AC-2 axe, AC-3 widths;
// AC-7 is AUTH-T-40). Wireframes: specs/003-auth-memberships/wireframes.md,
// sections 1.4, 2.4 and 3.4.

const { signUp, login, dashboard, shared } = authCopy;

const SCREENS = ["/signup", "/login", "/dashboard"] as const;
const COLOR_SCHEMES = ["light", "dark"] as const;
const FAULT_LOGIN = "login-fail";

const seeded: { dispose: () => Promise<void> }[] = [];

test.afterEach(async () => {
  for (const user of seeded.splice(0)) await user.dispose();
});

async function seedUser(
  overrides: Parameters<typeof createAuthTestUser>[0] = {},
): Promise<AuthTestUser> {
  const user = await createAuthTestUser(overrides);
  seeded.push(user);
  return user;
}

/** Signs in through the real /login form and waits for the dashboard. */
async function signIn(page: Page, user: AuthTestUser): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(shared.emailLabel).fill(user.email);
  await page
    .getByLabel(shared.passwordLabel, { exact: true })
    .fill(user.password);
  await page.getByRole("button", { name: login.submit }).click();
  await page.waitForURL("**/dashboard");
}

/** Opens a screen; /dashboard needs a signed-in user, the others none. */
async function openScreen(
  page: Page,
  screen: (typeof SCREENS)[number],
  user?: AuthTestUser,
): Promise<void> {
  if (screen === "/dashboard") {
    await signIn(page, user ?? (await seedUser()));
  } else {
    await page.goto(screen);
  }
}

/** True when the page scrolls sideways (content wider than the viewport). */
async function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
}

/** Accessible-ish name of the focused element, for comparing tab order. */
async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(body)";
    const labelled = el.getAttribute("aria-label");
    if (labelled) return labelled;
    const labels = (el as HTMLInputElement).labels;
    if (labels && labels.length > 0) return labels[0]!.textContent ?? "";
    return (el.textContent ?? "").trim();
  });
}

/** Presses Tab `count` times from the top and returns the focus sequence. */
async function tabSequence(page: Page, count: number): Promise<string[]> {
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press("Tab");
    names.push(await focusedName(page));
  }
  return names;
}

// ---- AUTH-FL-06-AC-2: axe, light and dark, including reachable states ------

for (const colorScheme of COLOR_SCHEMES) {
  test.describe(`axe in ${colorScheme} mode`, () => {
    test.use({ colorScheme });

    for (const screen of SCREENS) {
      test(`AUTH-NFR-04, AUTH-FL-06-AC-2: ${screen} has no axe violations at 1280px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await openScreen(page, screen);

        await expectNoAxeViolations(page);
      });

      test(`AUTH-NFR-04, AUTH-FL-06-AC-2: ${screen} has no axe violations at 375px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 375, height: 800 });
        await openScreen(page, screen);

        await expectNoAxeViolations(page);
      });
    }

    test("AUTH-NFR-04, AUTH-FL-06-AC-2: /signup with every field error shown has no axe violations", async ({
      page,
    }) => {
      await page.goto("/signup");
      await page.getByRole("button", { name: signUp.submit }).click();
      await expect(
        page.getByText(signUp.errors.firstNameRequired, { exact: true }),
      ).toBeVisible();

      await expectNoAxeViolations(page);
    });

    test("AUTH-NFR-04, AUTH-FL-06-AC-2: /login with the form-level alert shown has no axe violations", async ({
      page,
    }) => {
      await page.route("**/login", async (route: Route) => {
        const request = route.request();
        if (
          request.method() === "POST" &&
          request.headers()["next-action"] !== undefined
        ) {
          await route.continue({
            headers: { ...request.headers(), "x-fault": FAULT_LOGIN },
          });
        } else {
          await route.fallback();
        }
      });
      await page.goto("/login");
      await page.getByLabel(shared.emailLabel).fill("someone@example.com");
      await page.getByLabel(shared.passwordLabel, { exact: true }).fill("x");
      await page.getByRole("button", { name: login.submit }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: login.errors.serverFailure }),
      ).toBeVisible();

      await expectNoAxeViolations(page);
    });

    test("AUTH-NFR-04, AUTH-FL-06-AC-2: the /dashboard loading skeleton has no axe violations", async ({
      page,
    }) => {
      const user = await seedUser();
      await signIn(page, user);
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

// ---- AUTH-FL-06-AC-1: keyboard order and association -----------------------

test.describe("keyboard", () => {
  test("AUTH-FL-06-AC-1: /signup tab order follows the wireframe and ends on the Log in link", async ({
    page,
  }) => {
    await page.goto("/signup");

    const order = await tabSequence(page, 11);

    expect(order.slice(1)).toEqual([
      signUp.firstNameLabel,
      signUp.lastNameLabel,
      shared.emailLabel,
      shared.passwordLabel,
      shared.showPassword,
      signUp.confirmPasswordLabel,
      shared.showPassword,
      signUp.companyNameLabel,
      signUp.submit,
      signUp.loginLink,
    ]);
    // The first stop is the wordmark link (to "/").
    expect(order[0]).not.toBe("(body)");
  });

  test("AUTH-FL-06-AC-1: /signup is operable by keyboard alone and every field error is associated with its field", async ({
    page,
  }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: signUp.submit }).focus();

    await page.keyboard.press("Enter");

    const first = page.getByLabel(signUp.firstNameLabel);
    await expect(first).toBeFocused();
    await expect(first).toHaveAttribute("aria-invalid", "true");
    await expect(first).toHaveAccessibleDescription(
      new RegExp(signUp.errors.firstNameRequired),
    );
    await expect(
      page.getByLabel(shared.emailLabel),
    ).toHaveAccessibleDescription(new RegExp(shared.emailRequired));
    // The show/hide toggle works from the keyboard.
    await page
      .getByRole("button", { name: shared.showPassword })
      .first()
      .focus();
    await page.keyboard.press("Space");
    await expect(
      page.getByRole("button", { name: shared.hidePassword }),
    ).toHaveCount(1);
  });

  test("AUTH-FL-06-AC-1: /login tab order follows the wireframe", async ({
    page,
  }) => {
    await page.goto("/login");

    const order = await tabSequence(page, 6);

    expect(order.slice(1)).toEqual([
      shared.emailLabel,
      shared.passwordLabel,
      shared.showPassword,
      login.submit,
      login.signUpLink,
    ]);
  });

  test("AUTH-FL-06-AC-1: /login field error is associated with its field and focus is visible", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: login.submit }).click();

    const email = page.getByLabel(shared.emailLabel);
    await expect(email).toBeFocused();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveAccessibleDescription(
      new RegExp(shared.emailRequired),
    );
    const outline = await email.evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.outlineStyle}|${style.boxShadow}`;
    });
    expect(outline).not.toBe("none|none");
  });

  test("AUTH-FL-06-AC-1: /dashboard at 1280px tab order is skip link, wordmark, Dashboard, Log out", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openScreen(page, "/dashboard");

    const order = await tabSequence(page, 4);

    expect(order[0]).toBe("Skip to main content");
    expect(order[2]).toBe(dashboard.title);
    expect(order[3]).toBe(dashboard.logOut);
    expect(order[1]).not.toBe("(body)");
  });

  test("AUTH-FL-06-AC-1: /dashboard at 375px tab order is skip link, hamburger, Log out", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openScreen(page, "/dashboard");

    const order = await tabSequence(page, 3);

    expect(order).toEqual([
      "Skip to main content",
      "Open navigation",
      dashboard.logOut,
    ]);
  });
});

// ---- AUTH-FL-06-AC-3, AC-4: reflow and usability ---------------------------

test.describe("responsive", () => {
  for (const width of [320, 375, 1280]) {
    for (const screen of SCREENS) {
      test(`AUTH-NFR-05, AUTH-FL-06-AC-3: ${screen} has no horizontal scroll at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await openScreen(page, screen);

        expect(await hasHorizontalScroll(page)).toBe(false);
      });
    }
  }

  for (const width of [375, 1280]) {
    test(`AUTH-NFR-05, AUTH-FL-06-AC-3: /signup is usable at ${width}px (the submit button is reachable and inside the viewport width)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/signup");
      const submit = page.getByRole("button", { name: signUp.submit });

      await submit.scrollIntoViewIfNeeded();

      const box = await submit.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      await expect(submit).toBeEnabled();
    });

    test(`AUTH-NFR-05, AUTH-FL-06-AC-3: /login is usable at ${width}px (a visitor can submit and reach the dashboard)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      const user = await seedUser();

      await signIn(page, user);

      await expect(
        page.getByRole("heading", { level: 1, name: dashboard.title }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: dashboard.logOut }),
      ).toBeVisible();
    });
  }

  for (const width of [320, 375]) {
    test(`AUTH-FL-06-AC-4: /signup with 100-character names and company has no horizontal scroll at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/signup");
      await page.getByLabel(signUp.firstNameLabel).fill("W".repeat(100));
      await page.getByLabel(signUp.lastNameLabel).fill("W".repeat(100));
      await page.getByLabel(signUp.companyNameLabel).fill("W".repeat(100));
      await page.getByRole("button", { name: signUp.submit }).click();
      await expect(
        page.getByText(signUp.errors.passwordRequired, { exact: true }),
      ).toBeVisible();

      expect(await hasHorizontalScroll(page)).toBe(false);
    });

    test(`AUTH-FL-06-AC-4: /dashboard with a 100-character first name and company name has no horizontal scroll and keeps Log out visible at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      const user = await seedUser({
        firstName: "W".repeat(100),
        companyName: "W".repeat(100),
      });
      await signIn(page, user);

      expect(await hasHorizontalScroll(page)).toBe(false);
      const logOut = page.getByRole("button", { name: dashboard.logOut });
      await expect(logOut).toBeVisible();
      await expect(logOut).toBeInViewport({ ratio: 1 });
    });
  }
});

// ---- AUTH-FL-06-AC-5: drawer ----------------------------------------------

test.describe("mobile drawer on /dashboard", () => {
  test("AUTH-FL-06-AC-5: Escape closes the drawer and focus returns to the hamburger", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openScreen(page, "/dashboard");
    const hamburger = page.getByRole("button", { name: "Open navigation" });
    await hamburger.click();
    await expect(
      page.getByRole("dialog", { name: "Navigation" }),
    ).toBeVisible();

    await page.keyboard.press("Escape");

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(hamburger).toBeFocused();
    await expect(hamburger).toHaveAttribute("aria-expanded", "false");
  });
});

// ---- AUTH-FL-06-AC-6: focus after a form-level sign-up error --------------
// Asserted end to end in auth-signup.spec.ts (AUTH-T-27: "AUTH-FL-01-AC-12,
// AUTH-FL-06-AC-6"), so it is not repeated here.
