import "server-only";

import { asc, eq } from "drizzle-orm";

import { memberships, tenants, withRls, type VerifiedContext } from "@/db";
import { fromDbError } from "@/lib/db-error";

export type ActiveTenant = {
  readonly id: string;
  readonly name: string;
};

/** `no_membership` means the verified user belongs to no company (AUTH-FR-12). */
export type ActiveTenantOutcome =
  | { readonly status: "found"; readonly tenant: ActiveTenant }
  | { readonly status: "no_membership" };

/**
 * The active company is the caller's earliest membership (ADR 0019). This is
 * the ONLY place that encodes the rule; call it, never re-implement it.
 *
 * Order: `memberships.created_at`, then `memberships.tenant_id` as the
 * tie-break. The table has a composite primary key (tenant_id, user_id) and no
 * `id` column, and for one user `tenant_id` is unique, so the order is total.
 *
 * Runs under RLS: `memberships_select_own` limits rows to the caller and
 * `tenants_select_member` to member tenants.
 *
 * @throws AppError (`fromDbError`) when the database read fails.
 */
export async function getActiveTenant(
  ctx: VerifiedContext,
): Promise<ActiveTenantOutcome> {
  try {
    const rows = await withRls(ctx, (tx) =>
      tx
        .select({ id: tenants.id, name: tenants.name })
        .from(memberships)
        .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
        .where(eq(memberships.userId, ctx.userId))
        .orderBy(asc(memberships.createdAt), asc(memberships.tenantId))
        .limit(1),
    );
    const [tenant] = rows;
    return tenant === undefined
      ? { status: "no_membership" }
      : { status: "found", tenant };
  } catch (error) {
    throw fromDbError(error);
  }
}
