"use client";

// Must stay first: the shared schema runs in the browser (ADR 0014).
import "@/lib/zod-jitless";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { FormField } from "@/components/form/form-field";
import { PasswordInput } from "@/components/form/password-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { login } from "../actions/login";
import { authCopy } from "../copy";
import { loginSchema } from "../schemas/login-schema";

const { login: copy, shared } = authCopy;

type LoginFormValues = z.input<typeof loginSchema>;

/** Reserved `fieldErrors` key for form-level issues (ADR 0015). */
const FORM_LEVEL_KEY = "_form";

/**
 * Login form (AUTH-FR-05, 14). Client validation uses the same schema as the
 * server action. Wrong password and unknown email arrive as the same result and
 * produce the same Alert and focus target (the password field, AUTH-BR-10).
 * On success the action redirects, so no success state exists here.
 */
export function LoginForm() {
  const {
    control,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { isSubmitting },
  } = useForm<LoginFormValues, unknown, LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    defaultValues: { email: "", password: "" },
  });
  const [formError, setFormError] = useState<string | null>(null);
  // Remounting the password input returns its show/hide toggle to masked.
  const [passwordKey, setPasswordKey] = useState(0);

  function showFormError(message: string) {
    setFormError(message);
    resetField("password", { defaultValue: "" });
    setPasswordKey((key) => key + 1);
    // Wait for the remounted input before moving focus to it.
    requestAnimationFrame(() => {
      setFocus("password");
    });
  }

  const onValid = handleSubmit(async (values) => {
    setFormError(null);
    let result: Awaited<ReturnType<typeof login>>;
    try {
      result = await login(values);
    } catch {
      // The request itself failed (offline, server unreachable).
      showFormError(shared.networkFailure);
      return;
    }

    // Success redirects on the server; a returned result is always a failure.
    if (result.ok) {
      return;
    }

    if (result.error.type === "validation") {
      const fieldErrors = result.error.fieldErrors;
      if (fieldErrors?.[FORM_LEVEL_KEY] !== undefined) {
        showFormError(copy.errors.wrongCredentials);
        return;
      }
      const emailMessage = fieldErrors?.email?.[0];
      const passwordMessage = fieldErrors?.password?.[0];
      if (emailMessage !== undefined || passwordMessage !== undefined) {
        if (emailMessage !== undefined) {
          setError("email", { message: emailMessage });
        }
        if (passwordMessage !== undefined) {
          setError("password", { message: passwordMessage });
        }
        setFocus(emailMessage !== undefined ? "email" : "password");
        return;
      }
    }

    // `unexpected` and anything else: the fixed copy.
    showFormError(copy.errors.serverFailure);
  });

  return (
    <form
      noValidate
      aria-busy={isSubmitting}
      className="flex flex-col gap-6"
      onSubmit={onValid}
    >
      {formError !== null ? (
        <Alert variant="destructive" isAnnounced>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}
      <FormField control={control} name="email" label={shared.emailLabel}>
        {(field) => (
          <Input
            {...field}
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={shared.emailPlaceholder}
            readOnly={isSubmitting}
          />
        )}
      </FormField>
      <FormField control={control} name="password" label={shared.passwordLabel}>
        {(field) => (
          <PasswordInput
            key={passwordKey}
            {...field}
            autoComplete="current-password"
            readOnly={isSubmitting}
          />
        )}
      </FormField>
      <Button type="submit" isLoading={isSubmitting} className="w-full">
        {isSubmitting ? copy.submitting : copy.submit}
      </Button>
    </form>
  );
}
