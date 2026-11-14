import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { logger } from "@/lib/logger";
import { getUser, type VerifiedContext } from "@/modules/auth";
import { getOwnProfile } from "@/modules/users";
import { getActiveTenant, type ActiveTenant } from "@/modules/tenants";

/**
 * One Auth round trip per request, however many of the layout and the page
 * ask: `cache` dedupes within a single render pass. Each caller still verifies
 * the session itself, which is the point (the proxy is not the boundary,
 * ADR 0018).
 */
const verifySession = cache(getUser);

/**
 * Returns the verified identity or leaves the render.
 * - no session: redirect to `/login` before any content (AUTH-FL-03-AC-1, AC-3);
 * - Auth unreachable: throw so the platform error page shows, never a redirect
 *   (AUTH-FL-03-AC-6).
 */
export async function requireVerifiedContext(): Promise<VerifiedContext> {
  const outcome = await verifySession();
  switch (outcome.status) {
    case "authenticated":
      return outcome.context;
    case "no_session":
      return redirect("/login");
    case "auth_unreachable":
      throw new Error("Auth is unreachable");
    default:
      return assertNever(outcome);
  }
}

/**
 * The active company of the verified user (AUTH-FR-12). A user without a
 * membership is a broken state, not a normal one (the sign-up trigger creates
 * both rows): log one event with no identifiers and show the error page
 * (AUTH-FL-03-AC-8). A failing database read throws and does the same
 * (AUTH-FL-03-AC-11).
 */
export const requireActiveTenant = cache(
  async (ctx: VerifiedContext): Promise<ActiveTenant> => {
    const outcome = await getActiveTenant(ctx);
    if (outcome.status === "no_membership") {
      await logger.error("dashboard.no_membership");
      throw new Error("Verified user has no membership");
    }
    return outcome.tenant;
  },
);

/** Asserts the verified user has a profile; same failure handling as above. */
export async function requireOwnProfile(ctx: VerifiedContext): Promise<void> {
  const outcome = await getOwnProfile(ctx);
  if (outcome.status === "not_found") {
    await logger.error("dashboard.no_profile");
    throw new Error("Verified user has no profile");
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled outcome: ${JSON.stringify(value)}`);
}
