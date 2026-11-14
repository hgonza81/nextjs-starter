import { vi } from "vitest";

import { resolveLocalSupabase } from "../e2e/helpers/local-supabase";

/**
 * Helpers for integration tests that stand in for `next/headers` with an
 * in-memory cookie jar (epic 003, "Test mechanisms" b and d).
 */

const SESSION_COOKIE = /^sb-.*-auth-token(\.\d+)?$/;
const BASE64_PREFIX = "base64-";

/** Keeps the real header and payload of the session but corrupts the JWT signature. */
export function tamperSessionCookie(jar: Map<string, string>): void {
  let tampered = 0;
  for (const [name, value] of jar) {
    if (!SESSION_COOKIE.test(name) || !value.startsWith(BASE64_PREFIX)) {
      continue;
    }
    const session = JSON.parse(
      Buffer.from(value.slice(BASE64_PREFIX.length), "base64url").toString(),
    ) as { access_token: string };
    const [header, payload] = session.access_token.split(".");
    session.access_token = `${header}.${payload}.${"A".repeat(43)}`;
    jar.set(
      name,
      BASE64_PREFIX +
        Buffer.from(JSON.stringify(session)).toString("base64url"),
    );
    tampered += 1;
  }
  if (tampered === 0) {
    throw new Error("No session cookie found to tamper with");
  }
}

/** Makes every fetch to the local Auth URL reject like a network failure. Undo with `vi.unstubAllGlobals()`. */
export function stubAuthOutage(): void {
  const realFetch = globalThis.fetch;
  const authUrl = resolveLocalSupabase().url;
  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const target =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (target.startsWith(authUrl)) {
        return Promise.reject(new TypeError("fetch failed"));
      }
      return realFetch(input, init);
    },
  );
}
