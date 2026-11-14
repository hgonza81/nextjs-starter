import { describe, expect, it } from "vitest";

import { authCopy } from "../copy";
import { loginSchema } from "./login-schema";
import { signUpSchema } from "./sign-up-schema";

const { shared, signUp, login } = authCopy;

const validInput = {
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  password: "correct horse",
  confirmPassword: "correct horse",
  companyName: "Analytical Engines",
};

type SignUpField = keyof typeof validInput;

/** The valid input with one field removed (a missing field). */
function withoutField(field: SignUpField) {
  const copy: Partial<typeof validInput> = { ...validInput };
  delete copy[field];
  return copy;
}

/** Parses a sign-up input with one field overridden; returns the messages per field. */
function signUpErrors(overrides: Partial<typeof validInput>) {
  const result = signUpSchema.safeParse({ ...validInput, ...overrides });
  if (result.success) return {};
  const byField: Partial<Record<string, string[]>> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0]);
    (byField[key] ??= []).push(issue.message);
  }
  return byField;
}

/** Builds a syntactically valid email of exactly `length` characters. */
function emailOfLength(length: number): string {
  const local = "a".repeat(64);
  const suffix = ".com";
  const labelBudget = length - local.length - 1 - suffix.length;
  const labels: string[] = [];
  let remaining = labelBudget;
  while (remaining > 0) {
    // Each label is at most 63 characters, joined by a dot.
    const size = Math.min(63, remaining - (remaining > 64 ? 1 : 0));
    labels.push("b".repeat(size));
    remaining -= size + 1;
  }
  const email = `${local}@${labels.join(".")}${suffix}`;
  if (email.length !== length) throw new Error("test helper miscounted");
  return email;
}

describe("sign-up schema: names and company (AUTH-FR-02, AUTH-FL-01-AC-15, AC-18)", () => {
  const nameCases: {
    field: "firstName" | "lastName";
    required: string;
    tooLong: string;
  }[] = [
    {
      field: "firstName",
      required: signUp.errors.firstNameRequired,
      tooLong: signUp.errors.firstNameTooLong,
    },
    {
      field: "lastName",
      required: signUp.errors.lastNameRequired,
      tooLong: signUp.errors.lastNameTooLong,
    },
  ];

  describe.each(nameCases)("$field", ({ field, required, tooLong }) => {
    it.each([
      ["empty", ""],
      ["one space", " "],
      ["only spaces", "     "],
      ["tabs and spaces", " \t "],
    ])("AUTH-FR-02: %s is rejected as required", (_label, value) => {
      expect(signUpErrors({ [field]: value })[field]).toEqual([required]);
    });

    it.each([
      ["1 character", "A"],
      ["100 characters", "a".repeat(100)],
      ["100 emoji (200 UTF-16 units)", "😀".repeat(100)],
      ["50 decomposed letters (100 code points)", "é".repeat(50)],
    ])("AUTH-FL-01-AC-18: accepts %s", (_label, value) => {
      expect(signUpErrors({ [field]: value })[field]).toBeUndefined();
    });

    it.each([
      ["101 characters", "a".repeat(101)],
      ["101 emoji", "😀".repeat(101)],
      ["51 decomposed letters (102 code points)", "é".repeat(51)],
      [
        "101 characters after trimming surrounding spaces",
        " " + "a".repeat(100) + "b",
      ],
    ])("AUTH-FL-01-AC-18: rejects %s as too long", (_label, value) => {
      expect(signUpErrors({ [field]: value })[field]).toEqual([tooLong]);
    });

    it("AUTH-FR-02: trims surrounding spaces before counting and returns the trimmed value", () => {
      const result = signUpSchema.safeParse({
        ...validInput,
        [field]: `  ${"a".repeat(100)}  `,
      });
      expect(result.success).toBe(true);
      expect(result.data?.[field]).toBe("a".repeat(100));
    });

    it("AUTH-FR-02: accepts accents, apostrophes and hyphens", () => {
      expect(
        signUpErrors({ [field]: "Zoë O'Brien-Núñez" })[field],
      ).toBeUndefined();
    });

    it("AUTH-FR-02: reports a missing field as required", () => {
      const rest = withoutField(field);
      const result = signUpSchema.safeParse(rest);
      expect(
        result.error?.issues.find((i) => i.path[0] === field)?.message,
      ).toBe(required);
    });
  });

  describe("companyName", () => {
    const key = "companyName";

    it.each([
      ["empty", ""],
      ["only spaces", "      "],
    ])("AUTH-FL-01-AC-15: %s is rejected as required", (_label, value) => {
      expect(signUpErrors({ [key]: value })[key]).toEqual([
        signUp.errors.companyNameRequired,
      ]);
    });

    it.each([
      ["1 character", "A"],
      ["1 character padded with spaces", "  A  "],
      ["1 emoji", "😀"],
    ])("AUTH-FR-02: rejects %s as too short", (_label, value) => {
      expect(signUpErrors({ [key]: value })[key]).toEqual([
        signUp.errors.companyNameLength,
      ]);
    });

    it.each([
      ["2 characters", "AB"],
      ["100 characters", "a".repeat(100)],
      ["100 emoji", "😀".repeat(100)],
    ])("AUTH-FL-01-AC-18: accepts %s", (_label, value) => {
      expect(signUpErrors({ [key]: value })[key]).toBeUndefined();
    });

    it.each([
      ["101 characters", "a".repeat(101)],
      ["101 emoji", "😀".repeat(101)],
    ])("AUTH-FL-01-AC-18: rejects %s as too long", (_label, value) => {
      expect(signUpErrors({ [key]: value })[key]).toEqual([
        signUp.errors.companyNameLength,
      ]);
    });

    it("AUTH-FR-02: returns the trimmed company name", () => {
      const result = signUpSchema.safeParse({
        ...validInput,
        companyName: "  Acme  ",
      });
      expect(result.data?.companyName).toBe("Acme");
    });
  });
});

describe("sign-up schema: password (AUTH-FR-02, AUTH-NFR-03, AUTH-FL-01-AC-18)", () => {
  const withPassword = (password: string) =>
    signUpErrors({ password, confirmPassword: password }).password;

  it("AUTH-FR-02: rejects an empty password as required", () => {
    expect(
      signUpErrors({ password: "", confirmPassword: "" }).password,
    ).toEqual([signUp.errors.passwordRequired]);
  });

  it.each([
    ["7 characters", "a".repeat(7)],
    ["1 character", "a"],
    ["7 emoji (28 bytes)", "😀".repeat(7)],
  ])("AUTH-FR-02: rejects %s as too short", (_label, value) => {
    expect(withPassword(value)).toEqual([signUp.errors.passwordTooShort]);
  });

  it.each([
    ["8 characters", "a".repeat(8)],
    ["8 spaces (never trimmed)", " ".repeat(8)],
    ["8 emoji (32 bytes)", "😀".repeat(8)],
    ["72 ASCII bytes", "a".repeat(72)],
    ["18 emoji (72 bytes)", "😀".repeat(18)],
    ["36 two-byte characters (72 bytes)", "é".repeat(36)],
  ])("AUTH-FL-01-AC-18: accepts %s", (_label, value) => {
    expect(withPassword(value)).toBeUndefined();
  });

  it.each([
    ["73 ASCII bytes", "a".repeat(73)],
    ["25 emoji (100 bytes, 50 UTF-16 units)", "😀".repeat(25)],
    ["19 emoji (76 bytes)", "😀".repeat(19)],
    ["37 two-byte characters (74 bytes)", "é".repeat(37)],
    [
      "71 ASCII characters plus one two-byte character (73 bytes)",
      "a".repeat(71) + "é",
    ],
  ])("AUTH-FL-01-AC-18: rejects %s as too long", (_label, value) => {
    expect(withPassword(value)).toEqual([signUp.errors.passwordTooLong]);
  });

  it.each([
    ["leading spaces", "   secret-pass"],
    ["trailing spaces", "secret-pass   "],
    ["both", "  secret pass  "],
  ])("AUTH-NFR-03: keeps %s unchanged", (_label, value) => {
    const result = signUpSchema.safeParse({
      ...validInput,
      password: value,
      confirmPassword: value,
    });
    expect(result.data?.password).toBe(value);
    expect(result.data?.confirmPassword).toBe(value);
  });

  it("AUTH-NFR-03: counts the spaces of a padded password toward the byte limit", () => {
    expect(withPassword(" " + "a".repeat(72))).toEqual([
      signUp.errors.passwordTooLong,
    ]);
  });
});

describe("sign-up schema: confirmation (AUTH-FR-02)", () => {
  it("AUTH-FR-02: puts the mismatch error on the confirmation field", () => {
    expect(signUpErrors({ confirmPassword: "different pass" })).toEqual({
      confirmPassword: [signUp.errors.confirmPasswordMismatch],
    });
  });

  it("AUTH-FR-02: treats a case difference as a mismatch", () => {
    expect(
      signUpErrors({ confirmPassword: "CORRECT HORSE" }).confirmPassword,
    ).toEqual([signUp.errors.confirmPasswordMismatch]);
  });

  it("AUTH-FR-02: treats a trailing-space difference as a mismatch (passwords are not trimmed)", () => {
    expect(
      signUpErrors({ confirmPassword: "correct horse " }).confirmPassword,
    ).toEqual([signUp.errors.confirmPasswordMismatch]);
  });

  it("AUTH-FR-02: shows only the required message for an empty confirmation", () => {
    expect(signUpErrors({ confirmPassword: "" }).confirmPassword).toEqual([
      signUp.errors.confirmPasswordRequired,
    ]);
  });
});

describe("email (AUTH-FR-02, AUTH-FL-01-AC-18)", () => {
  const emailCases = [
    {
      schema: "sign-up",
      errors: (email: string) => signUpErrors({ email }).email,
    },
    {
      schema: "login",
      errors: (email: string) => {
        const result = loginSchema.safeParse({ email, password: "x" });
        return result.success
          ? undefined
          : result.error.issues
              .filter((i) => i.path[0] === "email")
              .map((i) => i.message);
      },
    },
  ];

  describe.each(emailCases)("$schema schema", ({ errors }) => {
    it.each([
      ["empty", ""],
      ["only spaces", "   "],
    ])("AUTH-FR-02: %s is rejected as required", (_label, value) => {
      expect(errors(value)).toEqual([shared.emailRequired]);
    });

    it.each([
      ["no at sign", "ada.example.com"],
      ["no domain", "ada@"],
      ["no local part", "@example.com"],
      ["no top-level domain", "ada@example"],
      ["inner space", "ada lovelace@example.com"],
      ["two at signs", "ada@@example.com"],
      ["HTML-looking", "<script>@example.com"],
    ])("AUTH-FR-02: rejects %s as invalid", (_label, value) => {
      expect(errors(value)).toEqual([shared.emailInvalid]);
    });

    it("AUTH-FL-01-AC-18: accepts an email of 254 characters", () => {
      expect(errors(emailOfLength(254))).toBeUndefined();
    });

    it("AUTH-FL-01-AC-18: rejects an email of 255 characters as too long", () => {
      expect(errors(emailOfLength(255))).toEqual([shared.emailTooLong]);
    });

    it("AUTH-FR-02: rejects a missing value as required", () => {
      const result =
        errors === emailCases[0]!.errors
          ? signUpSchema.safeParse({ ...validInput, email: undefined })
          : loginSchema.safeParse({ password: "x" });
      expect(
        result.error?.issues.find((i) => i.path[0] === "email")?.message,
      ).toBe(shared.emailRequired);
    });
  });

  it("AUTH-FR-02: trims and lowercases the email on sign-up", () => {
    const result = signUpSchema.safeParse({
      ...validInput,
      email: "  Ada.Lovelace@Example.COM  ",
    });
    expect(result.data?.email).toBe("ada.lovelace@example.com");
  });

  it("AUTH-FR-05: trims and lowercases the email on login", () => {
    const result = loginSchema.safeParse({
      email: "  ADA@Example.com ",
      password: "x",
    });
    expect(result.data?.email).toBe("ada@example.com");
  });

  it("AUTH-FR-02: measures an email's length after trimming", () => {
    const result = signUpSchema.safeParse({
      ...validInput,
      email: ` ${emailOfLength(254)} `,
    });
    expect(result.success).toBe(true);
  });
});

describe("sign-up schema: whole input", () => {
  it("AUTH-FR-02: accepts a valid input", () => {
    expect(signUpSchema.safeParse(validInput).success).toBe(true);
  });

  it.each(Object.keys(validInput) as SignUpField[])(
    "AUTH-FR-02: rejects an input without %s",
    (field) => {
      const rest = withoutField(field);
      const result = signUpSchema.safeParse(rest);
      expect(result.error?.issues.some((i) => i.path[0] === field)).toBe(true);
    },
  );

  it.each([null, 42, {}, ["a"]])(
    "AUTH-FR-02: rejects a non-string password (%j) with the required message",
    (value) => {
      const result = signUpSchema.safeParse({ ...validInput, password: value });
      expect(
        result.error?.issues.find((i) => i.path[0] === "password")?.message,
      ).toBe(signUp.errors.passwordRequired);
    },
  );

  it("AUTH-FR-02: reports one message per field when several fields are invalid", () => {
    const errors = signUpErrors({
      firstName: " ",
      lastName: "x".repeat(101),
      companyName: "A",
    });
    expect(errors).toEqual({
      firstName: [signUp.errors.firstNameRequired],
      lastName: [signUp.errors.lastNameTooLong],
      companyName: [signUp.errors.companyNameLength],
    });
  });
});

describe("login schema (AUTH-FR-05)", () => {
  const parse = (password: unknown) =>
    loginSchema.safeParse({ email: "ada@example.com", password });

  it("AUTH-FR-05: rejects an empty password with the required message", () => {
    expect(parse("").error?.issues.map((i) => i.message)).toEqual([
      login.errors.passwordRequired,
    ]);
  });

  it.each([null, undefined, 42])(
    "AUTH-FR-05: rejects a non-string password (%j) with the required message",
    (value) => {
      expect(parse(value).error?.issues.map((i) => i.message)).toEqual([
        login.errors.passwordRequired,
      ]);
    },
  );

  it.each([
    ["1 character", "x"],
    ["shorter than the sign-up minimum", "abc"],
    ["longer than 72 bytes", "a".repeat(200)],
    ["25 emoji", "😀".repeat(25)],
    // Current behavior: the password is never trimmed, so a single space is a
    // non-empty password and passes the schema (the spec is silent).
    ["a single space (never trimmed)", " "],
  ])("AUTH-FR-05: accepts any non-empty password: %s", (_label, value) => {
    expect(parse(value).success).toBe(true);
  });

  it.each([
    ["leading and trailing spaces", "  pass  "],
    ["a single space", " "],
  ])("AUTH-NFR-03: returns the password unchanged: %s", (_label, value) => {
    expect(parse(value).data?.password).toBe(value);
  });
});
