import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { authUserExists, createAuthTestUser } from "./helpers/auth-users";
import { expect, test } from "./helpers/fixtures";
import { resolveLocalSupabase } from "./helpers/local-supabase";
import { clearMessages, listMessages } from "./helpers/mail-catcher";

function* walkFiles(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walkFiles(path);
    else if (path.endsWith(".js")) yield path;
  }
}

// AUTH-NFR-06 / spec 10 "E2E environment (D5)": the `auth` project reaches the
// real local Auth service with isolated, disposable users. Environment smoke
// only; sign-up, login and dashboard behavior is tested in their own files.

test.describe("auth E2E environment", () => {
  test("AUTH-NFR-06: creates a confirmed user and deletes it without leaving anything behind", async () => {
    const user = await createAuthTestUser();
    expect(await authUserExists(user.id)).toBe(true);

    await user.dispose();

    expect(await authUserExists(user.id)).toBe(false);
  });

  test("AUTH-NFR-06: two users created in the same test have different emails", async () => {
    const first = await createAuthTestUser();
    const second = await createAuthTestUser();
    try {
      expect(first.email).not.toBe(second.email);
    } finally {
      await first.dispose();
      await second.dispose();
    }
  });

  test("AUTH-NFR-06: the mail catcher can be listed and cleared", async () => {
    const user = await createAuthTestUser();
    try {
      await clearMessages({ to: user.email });
      expect(await listMessages({ to: user.email })).toEqual([]);
    } finally {
      await user.dispose();
    }
  });

  test("AUTH-NFR-06: the app server of this project answers on its own port", async ({
    request,
  }) => {
    const response = await request.get("/api/health");

    expect(response.status()).toBe(200);
  });

  // Build-time inlining (docs/architecture.md): overriding NEXT_PUBLIC_* when
  // starting the server has no effect, so the build itself must carry the real
  // local values. The anon key is never printed.
  test("AUTH-NFR-06: the shared build carries the real local Supabase values, not placeholders", () => {
    const { anonKey, url } = resolveLocalSupabase();
    const bundles = [...walkFiles(join(process.cwd(), ".next", "server"))].map(
      (file) => readFileSync(file, "utf8"),
    );

    expect(bundles.some((code) => code.includes(anonKey))).toBe(true);
    expect(bundles.some((code) => code.includes(url))).toBe(true);
    expect(
      bundles.some((code) => code.includes("replace-with-local-anon-key")),
    ).toBe(false);
  });
});
