"use server";

import { isAuthApiError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { defineAction } from "@/lib/action";
import { validationError } from "@/lib/errors";
import { AUTH_FAULTS, isAuthFaultRequested } from "@/lib/fault-injection";
import { createActionSupabaseClient } from "@/lib/supabase/server";

import { authCopy } from "../copy";
import { loginSchema } from "../schemas/login-schema";

/** GoTrue error code for a wrong password or an unknown email (one code for both). */
const INVALID_CREDENTIALS_CODE = "invalid_credentials";

const SIGNED_IN_HOME = "/dashboard";

/**
 * Login Server Action (AUTH-FR-05, AUTH-NFR-02, 03). Revalidates the shared
 * schema on the server (the email is trimmed and lowercased there, the
 * password is sent unchanged), signs in with Auth so the session cookies are
 * set, and redirects to the dashboard.
 *
 * Results:
 * - invalid input: `validation` with field errors;
 * - wrong password or unknown email: the same `validation` result with a
 *   single `_form` error (AUTH-BR-10). Only the Auth error code
 *   `invalid_credentials` counts; message text is never matched;
 * - any other failure: `unexpected` with a `ref`. The screen shows the fixed
 *   `authCopy.login.errors.serverFailure`; Auth messages are never forwarded.
 *
 * The password is never logged or returned.
 */
export const login = defineAction({
  name: "auth.login",
  schema: loginSchema,
  handler: async (input) => {
    // Test seam (mechanism a2): takes the normal server-failure path.
    if (await isAuthFaultRequested(AUTH_FAULTS.login)) {
      throw new Error("Injected login fault.");
    }

    const supabase = await createActionSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error !== null) {
      if (isAuthApiError(error) && error.code === INVALID_CREDENTIALS_CODE) {
        throw validationError(authCopy.login.errors.wrongCredentials, {
          _form: [authCopy.login.errors.wrongCredentials],
        });
      }
      // Fixed text on purpose: the Auth message is not for the client or logs.
      throw new Error(
        `Supabase Auth login failed (status ${String(error.status ?? "none")}).`,
      );
    }

    redirect(SIGNED_IN_HOME);
  },
});
