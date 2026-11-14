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
import { TextLink } from "@/components/ui/text-link";
import { signUp } from "../actions/sign-up";
import { authCopy } from "../copy";
import { signUpSchema } from "../schemas/sign-up-schema";

const { signUp: copy, shared } = authCopy;

// Raw form values (before the schema trims and lowercases).
type SignUpFormValues = z.input<typeof signUpSchema>;

const FIELD_NAMES = [
  "firstName",
  "lastName",
  "email",
  "password",
  "confirmPassword",
  "companyName",
] as const satisfies readonly (keyof SignUpFormValues)[];

type FieldName = (typeof FIELD_NAMES)[number];

const isFieldName = (key: string): key is FieldName =>
  FIELD_NAMES.some((name) => name === key);

/** Ref callback: the Alert takes focus when it appears, so keyboard users are not left on a cleared field. */
function focusWhenMounted(element: HTMLElement | null) {
  element?.focus();
}

/** Email-exists message with its "Log in" part rendered as a link (AUTH-FL-01-AC-7). */
function renderEmailError(message: string) {
  if (message !== copy.errors.emailAlreadyRegistered) {
    return message;
  }
  const [before, after] = message.split(copy.loginLink);
  if (before === undefined || after === undefined) {
    return message;
  }
  return (
    <>
      {before}
      <TextLink href="/login">{copy.loginLink}</TextLink>
      {after}
    </>
  );
}

/**
 * Sign-up form (AUTH-FR-01, 02, 03, 11, 14). Client validation uses the same
 * schema as the server action; nothing is sent while it fails. On success the
 * action redirects to the dashboard, so no success state exists here.
 */
export function SignUpForm() {
  const {
    control,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    trigger,
    formState: { isSubmitting, touchedFields },
  } = useForm<SignUpFormValues, unknown, SignUpFormValues>({
    resolver: zodResolver(signUpSchema),
    mode: "onTouched",
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      confirmPassword: "",
      companyName: "",
    },
  });
  const [formError, setFormError] = useState<string | null>(null);
  // Remounting the password inputs returns their show/hide toggle to masked.
  const [passwordsKey, setPasswordsKey] = useState(0);

  function clearPasswords() {
    resetField("password", { defaultValue: "" });
    resetField("confirmPassword", { defaultValue: "" });
    setPasswordsKey((key) => key + 1);
  }

  function showFormError(message: string) {
    setFormError(message);
    clearPasswords();
  }

  const onValid = handleSubmit(async (values) => {
    setFormError(null);
    let result: Awaited<ReturnType<typeof signUp>>;
    try {
      result = await signUp(values);
    } catch {
      // The request itself failed (offline, server unreachable).
      showFormError(shared.networkFailure);
      return;
    }

    // Success redirects on the server; a returned result is always a failure.
    if (result.ok) {
      return;
    }

    if (result.error.type === "validation" && result.error.fieldErrors) {
      const entries = Object.entries(result.error.fieldErrors).filter(
        (entry): entry is [FieldName, readonly string[]] =>
          isFieldName(entry[0]),
      );
      const [firstEntry] = entries;
      if (firstEntry !== undefined) {
        for (const [name, messages] of entries) {
          const [message] = messages;
          if (message !== undefined) {
            setError(name, { message });
          }
        }
        clearPasswords();
        setFocus(firstEntry[0]);
        return;
      }
    }

    // `unexpected` and anything else: the fixed copy (note after AUTH-T-23).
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
        <Alert
          ref={focusWhenMounted}
          variant="destructive"
          isAnnounced
          tabIndex={-1}
          className="focus-ring"
        >
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}
      <FormField control={control} name="firstName" label={copy.firstNameLabel}>
        {(field) => (
          <Input {...field} autoComplete="given-name" readOnly={isSubmitting} />
        )}
      </FormField>
      <FormField control={control} name="lastName" label={copy.lastNameLabel}>
        {(field) => (
          <Input
            {...field}
            autoComplete="family-name"
            readOnly={isSubmitting}
          />
        )}
      </FormField>
      <FormField
        control={control}
        name="email"
        label={shared.emailLabel}
        renderError={renderEmailError}
      >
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
      <FormField
        control={control}
        name="password"
        label={shared.passwordLabel}
        hint={copy.passwordHint}
      >
        {(field) => (
          <PasswordInput
            key={passwordsKey}
            {...field}
            onChange={(event) => {
              field.onChange(event);
              // The confirmation re-validates when the password changes, once
              // it has been touched (wireframes 1.3).
              if (touchedFields.confirmPassword) {
                void trigger("confirmPassword");
              }
            }}
            autoComplete="new-password"
            readOnly={isSubmitting}
          />
        )}
      </FormField>
      <FormField
        control={control}
        name="confirmPassword"
        label={copy.confirmPasswordLabel}
      >
        {(field) => (
          <PasswordInput
            key={passwordsKey}
            {...field}
            autoComplete="new-password"
            readOnly={isSubmitting}
          />
        )}
      </FormField>
      <FormField
        control={control}
        name="companyName"
        label={copy.companyNameLabel}
      >
        {(field) => (
          <Input
            {...field}
            autoComplete="organization"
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
