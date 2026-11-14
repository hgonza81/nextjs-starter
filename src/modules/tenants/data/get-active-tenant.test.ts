import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/lib/errors";

/**
 * AUTH-T-34 (unit half). Requirement: AUTH-FR-12. Criterion: AUTH-FL-03-AC-9
 * (earliest membership wins, tie-break by `tenant_id`; the table has no `id`
 * column). `withRls` is replaced by a recording fake, so nothing reaches
 * Postgres; the same rule is proven against the real database in
 * tests/db/dashboard.test.ts.
 */

const rows = vi.hoisted(() => ({
  value: [] as unknown[],
  error: null as unknown,
}));
const orderByArgs = vi.hoisted(() => ({ value: [] as unknown[] }));
const limitArg = vi.hoisted(() => ({ value: undefined as unknown }));

vi.mock("@/db", async () => {
  // The schema has no env dependency; the pool-backed `@/db` entry has.
  const schema = await import("@/db/schema");
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: () => chain,
    orderBy: (...args: unknown[]) => {
      orderByArgs.value = args;
      return chain;
    },
    limit: (n: number) => {
      limitArg.value = n;
      return rows.error === null
        ? Promise.resolve(rows.value)
        : Promise.reject(rows.error);
    },
  };
  return {
    ...schema,
    withRls: (_ctx: unknown, run: (tx: unknown) => unknown) =>
      run({ select: () => chain }),
  };
});

import { getActiveTenant } from "./get-active-tenant";

const ctx = { userId: "6f1c5a3e-2b7d-4c1a-9e55-0a1b2c3d4e5f", claims: {} };
const dialect = new PgDialect();

beforeEach(() => {
  rows.value = [];
  rows.error = null;
  orderByArgs.value = [];
  limitArg.value = undefined;
});

describe("getActiveTenant ordering (AUTH-FL-03-AC-9)", () => {
  it("AUTH-FL-03-AC-9: orders by membership created_at, then tenant_id, both ascending, and takes one row", async () => {
    await getActiveTenant(ctx);

    const rendered = orderByArgs.value.map(
      (clause) => dialect.sqlToQuery(clause as SQL).sql,
    );
    expect(rendered).toEqual([
      '"memberships"."created_at" asc',
      '"memberships"."tenant_id" asc',
    ]);
    expect(limitArg.value).toBe(1);
  });
});

describe("getActiveTenant outcomes (AUTH-FR-12)", () => {
  it("AUTH-FR-12: returns the tenant of the first row", async () => {
    rows.value = [{ id: "t-1", name: "Acme" }];

    await expect(getActiveTenant(ctx)).resolves.toEqual({
      status: "found",
      tenant: { id: "t-1", name: "Acme" },
    });
  });

  it("AUTH-FR-12: returns no_membership when there are no rows", async () => {
    await expect(getActiveTenant(ctx)).resolves.toEqual({
      status: "no_membership",
    });
  });

  it("AUTH-FL-03-AC-11: a database failure surfaces as an unexpected AppError with a generic message", async () => {
    rows.error = new Error("connection to 127.0.0.1:54322 refused");

    const failure = await getActiveTenant(ctx).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(AppError);
    expect(failure).toMatchObject({ type: "unexpected" });
    expect((failure as Error).message).not.toContain("127.0.0.1");
  });
});
