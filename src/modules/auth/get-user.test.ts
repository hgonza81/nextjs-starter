import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getUserMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createReadSupabaseClient: async () => ({ auth: { getUser: getUserMock } }),
}));

import { getUser } from "./get-user";

beforeEach(() => {
  getUserMock.mockReset();
});

describe("getUser", () => {
  it("AUTH-FR-06: returns the verified context for a valid session", async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: "user-1", email: "a@example.test" } },
      error: null,
    });

    await expect(getUser()).resolves.toEqual({
      status: "authenticated",
      context: { userId: "user-1", claims: {} },
    });
  });

  it("AUTH-FR-06: a missing session is no_session", async () => {
    getUserMock.mockResolvedValue({
      data: { user: null },
      error: new AuthSessionMissingError(),
    });

    await expect(getUser()).resolves.toEqual({ status: "no_session" });
  });

  it.each([
    { label: "tampered", status: 401, code: "bad_jwt" },
    { label: "expired", status: 403, code: "session_expired" },
    { label: "revoked", status: 403, code: "session_not_found" },
  ])(
    "AUTH-FL-03-AC-7: a $label session (Auth answers $status) is no_session and does not throw",
    async ({ status, code }) => {
      getUserMock.mockResolvedValue({
        data: { user: null },
        error: new AuthApiError("rejected", status, code),
      });

      await expect(getUser()).resolves.toEqual({ status: "no_session" });
    },
  );

  it("AUTH-FR-06: no user and no error is no_session", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });

    await expect(getUser()).resolves.toEqual({ status: "no_session" });
  });

  it("AUTH-FL-03-AC-6: a network failure returned by supabase-js is auth_unreachable, never no_session", async () => {
    getUserMock.mockResolvedValue({
      data: { user: null },
      error: new AuthRetryableFetchError("fetch failed", 0),
    });

    await expect(getUser()).resolves.toEqual({ status: "auth_unreachable" });
  });

  it("AUTH-FL-03-AC-6: a 5xx from Auth is auth_unreachable", async () => {
    getUserMock.mockResolvedValue({
      data: { user: null },
      error: new AuthApiError("down", 503, "unexpected_failure"),
    });

    await expect(getUser()).resolves.toEqual({ status: "auth_unreachable" });
  });

  it("AUTH-FL-03-AC-6: a rejected call is auth_unreachable and does not throw", async () => {
    getUserMock.mockRejectedValue(new TypeError("fetch failed"));

    await expect(getUser()).resolves.toEqual({ status: "auth_unreachable" });
  });
});
