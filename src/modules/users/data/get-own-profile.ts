import "server-only";

import { eq } from "drizzle-orm";

import { profiles, withRls, type VerifiedContext } from "@/db";
import { fromDbError } from "@/lib/db-error";

export type OwnProfile = {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
};

/** `not_found` means the verified user has no profile row (AUTH-FR-12). */
export type OwnProfileOutcome =
  | { readonly status: "found"; readonly profile: OwnProfile }
  | { readonly status: "not_found" };

/**
 * Reads the caller's own profile under RLS (`profiles_select_own`).
 *
 * `ctx` is the verified identity from `auth`, typed from `@/db` because
 * modules must not import each other.
 *
 * @throws AppError (`fromDbError`) when the database read fails.
 */
export async function getOwnProfile(
  ctx: VerifiedContext,
): Promise<OwnProfileOutcome> {
  try {
    const rows = await withRls(ctx, (tx) =>
      tx
        .select({
          id: profiles.id,
          firstName: profiles.firstName,
          lastName: profiles.lastName,
        })
        .from(profiles)
        // RLS already limits rows to the caller; the filter keeps the intent
        // explicit and the query valid if the policy ever widens.
        .where(eq(profiles.id, ctx.userId))
        .limit(1),
    );
    const [profile] = rows;
    return profile === undefined
      ? { status: "not_found" }
      : { status: "found", profile };
  } catch (error) {
    throw fromDbError(error);
  }
}
