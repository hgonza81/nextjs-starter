"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { AUTH_FAULTS, isAuthFaultRequested } from "@/lib/fault-injection";
import { createActionSupabaseClient } from "@/lib/supabase/server";

import { defineAuthedAction } from "../define-authed-action";

const LOGIN_PATH = "/login";

/**
 * Sign-out Server Action (AUTH-FR-07, decision D8, ADR 0018).
 *
 * Local scope: ends this session only, so the user's other devices stay signed
 * in. The Auth cookies are removed through the action client's `setAll`
 * (spike outcome in ADR 0018), then the user lands on `/login`.
 *
 * Results: on success the action redirects and never returns. A failure is an
 * `unexpected` result with a `ref`; the user stays on the dashboard and the
 * screen shows the error toast with a retry. `forbidden` means the session is
 * already gone (for example, signed out in another tab).
 */
export const signOut = defineAuthedAction({
  name: "auth.signOut",
  schema: z.object({}),
  handler: async () => {
    // Test seam (mechanism a2): takes the normal server-failure path.
    if (await isAuthFaultRequested(AUTH_FAULTS.signOut)) {
      throw new Error("Injected sign-out fault.");
    }

    const supabase = await createActionSupabaseClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error !== null) {
      // Fixed text on purpose: the Auth message is not for the client or logs.
      throw new Error(
        `Supabase Auth sign-out failed (status ${String(error.status ?? "none")}).`,
      );
    }

    redirect(LOGIN_PATH);
  },
});
