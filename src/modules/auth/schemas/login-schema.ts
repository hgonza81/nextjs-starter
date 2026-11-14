// Must stay the first import: these schemas also run in the browser (ADR 0014).
import "@/lib/zod-jitless";

import { z } from "zod";

import { authCopy } from "../copy";
import { emailField } from "./fields";

const { login, shared } = authCopy;

/**
 * Login input, shared by the form and the server action (AUTH-FR-05).
 * The password is only required to be non-empty and is never trimmed: the
 * credential check belongs to Auth, and an over-long password is simply wrong.
 */
export const loginSchema = z.object({
  email: emailField({
    required: shared.emailRequired,
    invalid: shared.emailInvalid,
    tooLong: shared.emailTooLong,
  }),
  password: z
    .string({ error: login.errors.passwordRequired })
    .min(1, login.errors.passwordRequired),
});

export type LoginInput = z.infer<typeof loginSchema>;
