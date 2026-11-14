import { execFileSync } from "node:child_process";

// Connection values of the LOCAL Supabase stack for the `auth` E2E project
// and its helpers (AUTH-T-03, spec 10 "E2E environment (D5)").
//
// Order: real environment variables first (CI passes the real values to the
// E2E step), then `supabase status -o env` of the running local stack. The
// `.env.example` placeholder anon key is never accepted. Values are local-only
// and not secrets, but they are never printed.
//
// Safety: the URL must be loopback, so the helpers (which create and delete
// users with the service-role key) can never touch a shared or cloud project.

export type LocalSupabase = {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  mailpitUrl: string;
  databaseUrl: string;
  databaseMigrationUrl: string;
};

const PLACEHOLDER_PREFIX = "replace-with";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

const DATABASE_URL =
  "postgresql://app_backend:app_backend_local_password@127.0.0.1:54322/postgres";
const DATABASE_MIGRATION_URL =
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

function readStatus(): Record<string, string> {
  let output: string;
  try {
    output = execFileSync(
      "pnpm",
      ["--silent", "exec", "supabase", "status", "-o", "env"],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
  } catch {
    throw new Error(
      "Could not read the local Supabase status. Start the stack with `pnpm db:start` (Auth must run).",
    );
  }
  const values: Record<string, string> = {};
  for (const line of output.split("\n")) {
    const match = /^([A-Z_]+)="(.*)"$/.exec(line.trim());
    if (match?.[1] !== undefined && match[2] !== undefined) {
      values[match[1]] = match[2];
    }
  }
  return values;
}

let cached: LocalSupabase | undefined;

export function resolveLocalSupabase(): LocalSupabase {
  if (cached !== undefined) return cached;

  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const envAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const envService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const usable = (value: string | undefined): value is string =>
    value !== undefined &&
    value !== "" &&
    !value.startsWith(PLACEHOLDER_PREFIX) &&
    value !== "local-test-anon-key";

  const needsStatus =
    !usable(envAnon) || !usable(envService) || !usable(envUrl);
  const status = needsStatus ? readStatus() : {};

  const url = usable(envUrl) ? envUrl : status.API_URL;
  const anonKey = usable(envAnon) ? envAnon : status.ANON_KEY;
  const serviceRoleKey = usable(envService)
    ? envService
    : status.SERVICE_ROLE_KEY;
  const mailpitUrl =
    process.env.MAILPIT_URL ?? status.MAILPIT_URL ?? "http://127.0.0.1:54324";

  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Local Supabase values are incomplete (URL, anon key, service-role key).",
    );
  }
  for (const [label, value] of [
    ["Supabase URL", url],
    ["mail catcher URL", mailpitUrl],
  ] as const) {
    const host = new URL(value).hostname;
    if (!LOOPBACK_HOSTS.has(host)) {
      throw new Error(
        `${label} points at "${host}", which is not the local machine. The auth E2E helpers create and delete users and must only run against the local stack.`,
      );
    }
  }

  cached = {
    url,
    anonKey,
    serviceRoleKey,
    mailpitUrl,
    databaseUrl: process.env.DATABASE_URL || DATABASE_URL,
    databaseMigrationUrl:
      process.env.DATABASE_MIGRATION_URL || DATABASE_MIGRATION_URL,
  };
  return cached;
}
