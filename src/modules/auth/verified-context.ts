import type { VerifiedContext as DatabaseContext } from "@/db";

/**
 * Identity of a user whose session Supabase Auth has just validated with
 * `getUser()` (ADR 0018). It is the only object `auth` hands out for "who is
 * calling", and it is assignable to `withRls`, which trusts it completely:
 * build it only from a validated `getUser()` result, never from a cookie
 * decoded locally or from request input.
 *
 * It carries no tenant: the active company is resolved separately (ADR 0019).
 */
export type VerifiedContext = Pick<DatabaseContext, "userId" | "claims">;
