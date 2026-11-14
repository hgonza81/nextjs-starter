// Must stay the first import: these schemas also run in the browser (ADR 0014).
import "@/lib/zod-jitless";

import { z } from "zod";

/** Number of Unicode code points, so an emoji or a combined character is not counted in UTF-16 units. */
function countCharacters(value: string): number {
  return [...value].length;
}

type LengthMessages = {
  /** Shown for an empty or whitespace-only value and for a missing or non-string one. */
  readonly required: string;
  /** Shown when the value is shorter than the minimum (omit when the minimum is 1). */
  readonly tooShort?: string;
  readonly tooLong: string;
};

/**
 * Trimmed text counted in Unicode characters (names and company name, D4).
 * Reports at most one issue per value, so a field shows a single message.
 */
export function trimmedText(
  range: { readonly min: number; readonly max: number },
  messages: LengthMessages,
) {
  return z
    .string({ error: messages.required })
    .trim()
    .superRefine((value, context) => {
      const length = countCharacters(value);
      if (length === 0) {
        context.addIssue({ code: "custom", message: messages.required });
      } else if (length < range.min) {
        context.addIssue({
          code: "custom",
          message: messages.tooShort ?? messages.required,
        });
      } else if (length > range.max) {
        context.addIssue({ code: "custom", message: messages.tooLong });
      }
    });
}

const EMAIL_MAX_CHARACTERS = 254;

/**
 * Email: trimmed, lowercased, at most 254 characters, valid format (D4).
 * Lowercasing here mirrors GoTrue's own normalization (architecture.md, "Email").
 */
export function emailField(messages: {
  readonly required: string;
  readonly invalid: string;
  readonly tooLong: string;
}) {
  return z
    .string({ error: messages.required })
    .trim()
    .toLowerCase()
    .superRefine((value, context) => {
      if (value.length === 0) {
        context.addIssue({ code: "custom", message: messages.required });
      } else if (countCharacters(value) > EMAIL_MAX_CHARACTERS) {
        context.addIssue({ code: "custom", message: messages.tooLong });
      } else if (!z.email().safeParse(value).success) {
        context.addIssue({ code: "custom", message: messages.invalid });
      }
    });
}

const PASSWORD_MIN_CHARACTERS = 8;
// 18 code points are at most 72 UTF-8 bytes (4 bytes each), so the bcrypt and
// GoTrue limit of 72 bytes can never be exceeded, whatever the characters (D4).
const PASSWORD_MAX_CHARACTERS = 18;

/**
 * Sign-up password: 8 characters minimum, 18 characters maximum, never
 * trimmed (leading and trailing spaces are part of the password, D4).
 */
export function newPasswordField(messages: {
  readonly required: string;
  readonly tooShort: string;
  readonly tooLong: string;
}) {
  return z
    .string({ error: messages.required })
    .superRefine((value, context) => {
      if (value.length === 0) {
        context.addIssue({ code: "custom", message: messages.required });
      } else if (countCharacters(value) < PASSWORD_MIN_CHARACTERS) {
        context.addIssue({ code: "custom", message: messages.tooShort });
      } else if (countCharacters(value) > PASSWORD_MAX_CHARACTERS) {
        context.addIssue({ code: "custom", message: messages.tooLong });
      }
    });
}
