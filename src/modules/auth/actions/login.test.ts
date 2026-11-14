import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * AUTH-T-29 (unit half): error mapping of the login action.
 * Requirement: AUTH-FR-05; criteria AUTH-FL-02-AC-1 to AC-5, AC-7, AC-8 (logic part).
 *
 * The Supabase client is replaced, so Auth errors of any code and status can
 * be returned. Only the error code `invalid_credentials` becomes the
 * wrong-credentials copy; everything else becomes `unexpected` with a `ref`,
 * and no Auth message reaches the result.
 */

const signInWithPassword = vi.hoisted(() => vi.fn());
const faultRequested = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createActionSupabaseClient: async () => ({ auth: { signInWithPassword } }),
}));

vi.mock("@/lib/fault-injection", () => ({
  AUTH_FAULTS: { login: "login-fail" },
  isAuthFaultRequested: faultRequested,
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    warn: vi.fn(async () => undefined),
    exception: vi.fn(async () => undefined),
  },
}));

import { authCopy } from "../copy";
import { login } from "./login";

const VALID = { email: "ana@example.test", password: "Pw-secret-1" };
const AUTH_MESSAGE = "Auth says: leaked internal detail 9f3a";

beforeEach(() => {
  signInWithPassword.mockReset();
  faultRequested.mockReset();
  faultRequested.mockResolvedValue(false);
});

describe("login: Auth error mapping", () => {
  it("AUTH-FL-02-AC-2, AC-3, AC-8: invalid_credentials gives one _form error with the wrong-credentials copy", async () => {
    signInWithPassword.mockResolvedValue({
      error: new AuthApiError(AUTH_MESSAGE, 400, "invalid_credentials"),
    });

    const result = await login(VALID);

    expect(result).toEqual({
      ok: false,
      error: {
        type: "validation",
        message: authCopy.login.errors.wrongCredentials,
        fieldErrors: { _form: [authCopy.login.errors.wrongCredentials] },
      },
    });
  });

  it.each([
    ["email_not_confirmed", 400],
    ["over_request_rate_limit", 429],
    ["user_banned", 400],
    ["unexpected_failure", 500],
    ["validation_failed", 422],
    ["", 400],
  ])(
    "AUTH-FL-02-AC-5: Auth code %j (status %i) gives unexpected with a ref and no Auth message",
    async (code, status) => {
      signInWithPassword.mockResolvedValue({
        error: new AuthApiError(AUTH_MESSAGE, status, code),
      });

      const result = await login(VALID);

      expect(result).toMatchObject({
        ok: false,
        error: {
          type: "unexpected",
          ref: expect.stringMatching(/^[0-9a-f]{8}$/),
        },
      });
      const text = JSON.stringify(result);
      expect(text).not.toContain(AUTH_MESSAGE);
      expect(text).not.toContain(code === "" ? AUTH_MESSAGE : code);
      expect(text).not.toContain(authCopy.login.errors.wrongCredentials);
    },
  );

  it("AUTH-FL-02-AC-5: a message saying 'Invalid login credentials' without the code is not treated as wrong credentials", async () => {
    signInWithPassword.mockResolvedValue({
      error: new AuthApiError(
        "Invalid login credentials",
        400,
        "some_other_code",
      ),
    });

    const result = await login(VALID);

    expect(result).toMatchObject({ ok: false, error: { type: "unexpected" } });
  });

  it("AUTH-FL-02-AC-5: the code invalid_credentials on a non-API error is not treated as wrong credentials", async () => {
    const error = Object.assign(new Error(AUTH_MESSAGE), {
      code: "invalid_credentials",
    });
    signInWithPassword.mockResolvedValue({ error });

    const result = await login(VALID);

    expect(result).toMatchObject({ ok: false, error: { type: "unexpected" } });
    expect(JSON.stringify(result)).not.toContain(AUTH_MESSAGE);
  });

  it("AUTH-FL-02-AC-5: a network-level Auth error gives unexpected and no message", async () => {
    signInWithPassword.mockResolvedValue({
      error: new AuthRetryableFetchError(AUTH_MESSAGE, 0),
    });

    const result = await login(VALID);

    expect(result).toMatchObject({ ok: false, error: { type: "unexpected" } });
    expect(JSON.stringify(result)).not.toContain(AUTH_MESSAGE);
  });

  it("AUTH-FL-02-AC-5: a thrown client failure gives unexpected and no message", async () => {
    signInWithPassword.mockRejectedValue(new Error(AUTH_MESSAGE));

    const result = await login(VALID);

    expect(result).toMatchObject({ ok: false, error: { type: "unexpected" } });
    expect(JSON.stringify(result)).not.toContain(AUTH_MESSAGE);
  });
});

describe("login: input handling", () => {
  it("AUTH-FL-02-AC-7: sends the email trimmed and lowercased and the password unchanged", async () => {
    signInWithPassword.mockResolvedValue({
      error: new AuthApiError(AUTH_MESSAGE, 400, "invalid_credentials"),
    });

    await login({
      email: "  ANA@Example.TEST ",
      password: "  pw with spaces  ",
    });

    expect(signInWithPassword).toHaveBeenCalledExactlyOnceWith({
      email: "ana@example.test",
      password: "  pw with spaces  ",
    });
  });

  it.each([
    ["empty email", { email: "", password: "x" }, "email"],
    ["empty password", { email: VALID.email, password: "" }, "password"],
  ])(
    "AUTH-FL-02-AC-4: %s is rejected without calling Auth",
    async (_name, input, field) => {
      const result = await login(input);

      expect(result).toMatchObject({
        ok: false,
        error: {
          type: "validation",
          fieldErrors: { [field]: expect.any(Array) },
        },
      });
      expect(signInWithPassword).not.toHaveBeenCalled();
    },
  );

  it("AUTH-FL-02-AC-5: the fault seam gives unexpected without calling Auth", async () => {
    faultRequested.mockResolvedValue(true);

    const result = await login(VALID);

    expect(result).toMatchObject({ ok: false, error: { type: "unexpected" } });
    expect(JSON.stringify(result)).not.toContain("Injected");
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("AUTH-FL-02-AC-1: success redirects to /dashboard", async () => {
    signInWithPassword.mockResolvedValue({ error: null });

    const thrown = await login(VALID).then(
      () => undefined,
      (e: unknown) => e,
    );

    expect((thrown as { digest?: string }).digest).toMatch(
      /^NEXT_REDIRECT;[a-z]+;\/dashboard;/,
    );
  });
});
