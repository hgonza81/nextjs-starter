import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    exception: vi.fn(),
  },
}));

const getUserMock = vi.hoisted(() => vi.fn());
vi.mock("./get-user", () => ({ getUser: getUserMock }));

import { defineAuthedAction } from "./define-authed-action";

const schema = z.object({ name: z.string().min(1) });
const handler = vi.fn();

const action = () =>
  defineAuthedAction({ name: "test.authed", schema, handler });

beforeEach(() => {
  getUserMock.mockReset();
  handler.mockReset();
  handler.mockResolvedValue("done");
});

describe("defineAuthedAction", () => {
  it("AUTH-FR-06: without a session returns forbidden and never runs the handler", async () => {
    getUserMock.mockResolvedValue({ status: "no_session" });

    const result = await action()({ name: "x" });

    expect(result).toMatchObject({ ok: false, error: { type: "forbidden" } });
    expect(handler).not.toHaveBeenCalled();
  });

  it("AUTH-FR-06: with a session runs the handler with the parsed input and the verified context", async () => {
    const context = { userId: "user-1", claims: {} };
    getUserMock.mockResolvedValue({ status: "authenticated", context });

    const result = await action()({ name: "x", extra: "dropped" });

    expect(result).toEqual({ ok: true, data: "done" });
    expect(handler).toHaveBeenCalledExactlyOnceWith({ name: "x" }, context);
  });

  it("AUTH-FL-03-AC-6: an Auth outage is reported as unexpected with a ref, not as forbidden", async () => {
    getUserMock.mockResolvedValue({ status: "auth_unreachable" });

    const result = await action()({ name: "x" });

    expect(result).toMatchObject({
      ok: false,
      error: { type: "unexpected" },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("AUTH-FR-06: invalid input returns validation before any session lookup", async () => {
    const result = await action()({ name: "" });

    expect(result).toMatchObject({ ok: false, error: { type: "validation" } });
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it("AUTH-FR-06: an error thrown by the handler is mapped, not leaked", async () => {
    getUserMock.mockResolvedValue({
      status: "authenticated",
      context: { userId: "user-1", claims: {} },
    });
    handler.mockRejectedValue(new Error("secret internal detail"));

    const result = await action()({ name: "x" });

    expect(result).toMatchObject({ ok: false, error: { type: "unexpected" } });
    expect(JSON.stringify(result)).not.toContain("secret internal detail");
  });
});
