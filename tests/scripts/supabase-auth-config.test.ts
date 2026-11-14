import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// AUTH-NFR-08: the local Supabase Auth settings the epic depends on are
// asserted so that a later change fails loudly. File-level check, no stack
// needed. The cloud half is a pre-deploy checklist item (AUTH-T-41).
const CONFIG_PATH = fileURLToPath(
  new URL("../../supabase/config.toml", import.meta.url),
);

/** Returns the raw value of `key` inside `[section]`, ignoring comments. */
function readTomlValue(
  toml: string,
  section: string,
  key: string,
): string | undefined {
  let current = "";
  let found: string | undefined;
  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const header = /^\[([^\]]+)\]\s*(#.*)?$/.exec(line);
    if (header) {
      current = header[1]!.trim();
      continue;
    }
    if (current !== section) continue;
    const pair = /^([A-Za-z0-9_.-]+)\s*=\s*([^#]*?)\s*(#.*)?$/.exec(line);
    if (pair && pair[1] === key) found = pair[2];
  }
  return found;
}

describe("supabase/config.toml Auth settings", () => {
  const toml = readFileSync(CONFIG_PATH, "utf8");

  it("AUTH-NFR-08: [auth] has minimum_password_length = 8 (AUTH-FR-02 password minimum)", () => {
    expect(
      readTomlValue(toml, "auth", "minimum_password_length"),
      "The Auth server must enforce the same 8-character minimum as the application schema (AUTH-FR-02).",
    ).toBe("8");
  });

  it("AUTH-NFR-08: [auth.email] has enable_confirmations = false", () => {
    expect(
      readTomlValue(toml, "auth.email", "enable_confirmations"),
      "Turning email confirmations on changes sign-up step 5: sign-up would no longer return a session, so the user would not be signed in and redirected to /dashboard at once (ADR 0017). Update the flow and the spec before changing this.",
    ).toBe("false");
  });

  describe("readTomlValue (self-check of the parser)", () => {
    it("AUTH-NFR-08: reads a key only from the requested section", () => {
      const sample =
        "[auth]\nminimum_password_length = 6\n[auth.email]\nminimum_password_length = 8\n";

      expect(readTomlValue(sample, "auth", "minimum_password_length")).toBe(
        "6",
      );
    });

    it("AUTH-NFR-08: ignores commented-out keys and trailing comments", () => {
      const sample =
        "[auth.email]\n# enable_confirmations = false\nenable_confirmations = true # on\n";

      expect(readTomlValue(sample, "auth.email", "enable_confirmations")).toBe(
        "true",
      );
    });
  });
});
