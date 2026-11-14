// Must stay the first import: these schemas also run in the browser (ADR 0014).
import "@/lib/zod-jitless";

import { z } from "zod";

import { authCopy } from "../copy";
import { emailField, newPasswordField, trimmedText } from "./fields";

const { signUp, shared } = authCopy;

/**
 * Sign-up input, shared by the form and the server action (AUTH-FR-02, D4).
 * Parsing returns the trimmed names and company and the lowercased email;
 * the password is returned unchanged.
 */
export const signUpSchema = z
  .object({
    firstName: trimmedText(
      { min: 1, max: 100 },
      {
        required: signUp.errors.firstNameRequired,
        tooLong: signUp.errors.firstNameTooLong,
      },
    ),
    lastName: trimmedText(
      { min: 1, max: 100 },
      {
        required: signUp.errors.lastNameRequired,
        tooLong: signUp.errors.lastNameTooLong,
      },
    ),
    email: emailField({
      required: shared.emailRequired,
      invalid: shared.emailInvalid,
      tooLong: shared.emailTooLong,
    }),
    password: newPasswordField({
      required: signUp.errors.passwordRequired,
      tooShort: signUp.errors.passwordTooShort,
      tooLong: signUp.errors.passwordTooLong,
    }),
    confirmPassword: z
      .string({ error: signUp.errors.confirmPasswordRequired })
      .min(1, signUp.errors.confirmPasswordRequired),
    companyName: trimmedText(
      { min: 2, max: 100 },
      {
        required: signUp.errors.companyNameRequired,
        tooShort: signUp.errors.companyNameLength,
        tooLong: signUp.errors.companyNameLength,
      },
    ),
  })
  .refine(
    // An empty confirmation already has its own "required" message.
    (input) =>
      input.confirmPassword === "" || input.password === input.confirmPassword,
    {
      // The error belongs to the confirmation field (AUTH-FR-02).
      path: ["confirmPassword"],
      message: signUp.errors.confirmPasswordMismatch,
    },
  );

export type SignUpInput = z.infer<typeof signUpSchema>;
