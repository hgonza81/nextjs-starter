"use server";

import { isAuthApiError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { defineAction } from "@/lib/action";
import { validationError } from "@/lib/errors";
import { AUTH_FAULTS, isAuthFaultRequested } from "@/lib/fault-injection";
import { createActionSupabaseClient } from "@/lib/supabase/server";

import { authCopy } from "../copy";
import { signUpSchema } from "../schemas/sign-up-schema";

/** GoTrue error code for an email that is already registered (ADR 0017 spike). */
const EMAIL_EXISTS_CODE = "user_already_exists";

const SIGNED_IN_HOME = "/dashboard";

/**
 * Sign-up Server Action (AUTH-FR-02, 03, 04, 10, 11). Revalidates the shared
 * schema on the server, creates the Auth user with the names and company in
 * `user_metadata` (the `handle_new_user` trigger creates profile, tenant and
 * membership in the same transaction, ADR 0017), and redirects to the
 * dashboard with the session cookies set (email confirmation is off).
 *
 * Results:
 * - invalid input: `validation` with field errors, nothing created;
 * - email already registered: `validation` with an `email` field error. Only
 *   the Auth error code `user_already_exists` counts; message text is never
 *   matched;
 * - any other failure (including HTTP 500, which a trigger failure and the
 *   loser of a concurrent duplicate sign-up share): `unexpected` with a `ref`.
 *   The screen shows the fixed `authCopy.signUp.errors.serverFailure`; Auth and
 *   database messages are never forwarded.
 *
 * The password is never logged or returned.
 */
export const signUp = defineAction({
  name: "auth.signUp",
  schema: signUpSchema,
  handler: async (input) => {
    // Test seam (mechanism a2): takes the normal server-failure path.
    if (await isAuthFaultRequested(AUTH_FAULTS.signUp)) {
      throw new Error("Injected sign-up fault.");
    }

    const supabase = await createActionSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          first_name: input.firstName,
          last_name: input.lastName,
          company_name: input.companyName,
        },
      },
    });

    if (error !== null) {
      if (isAuthApiError(error) && error.code === EMAIL_EXISTS_CODE) {
        throw validationError(authCopy.signUp.errors.emailAlreadyRegistered, {
          email: [authCopy.signUp.errors.emailAlreadyRegistered],
        });
      }
      // Fixed text on purpose: the Auth message is not for the client or logs.
      throw new Error(
        `Supabase Auth sign-up failed (status ${String(error.status ?? "none")}).`,
      );
    }

    // Confirmation is off, so a missing session means a misconfigured stack.
    if (data.session === null) {
      throw new Error("Supabase Auth sign-up returned no session.");
    }

    redirect(SIGNED_IN_HOME);
  },
});
