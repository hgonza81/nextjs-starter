import "server-only";

import { redirect } from "next/navigation";

import { getUser } from "@/modules/auth";

/**
 * Sends a verified user away from `/login` and `/signup` (AUTH-FR-08).
 * - authenticated: redirect to `/dashboard`, always; no query string is read,
 *   so there is no `next` parameter and no open redirect (AUTH-FL-05-AC-3);
 * - no session: render the page;
 * - Auth unreachable: render the page as for a signed-out visitor, no redirect;
 *   the form shows its error on submit (AUTH-FL-05-AC-5).
 */
export async function redirectSignedInVisitor(): Promise<void> {
  const outcome = await getUser();
  if (outcome.status === "authenticated") {
    redirect("/dashboard");
  }
}
