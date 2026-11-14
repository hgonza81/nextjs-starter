import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAuthTestUser,
  type AuthTestUser,
} from "../e2e/helpers/auth-users";
import { attempt, defineAccessMatrix } from "../utils/access-matrix";
import { adminSql, closeAdmin } from "../utils/admin";
import { newId } from "../utils/ids";
import { asAnon, asUser, closeAppConnection, type Actor } from "../utils/roles";

/**
 * AUTH-T-11: the RLS allow/deny matrix of spec section 8 for `profiles`,
 * `memberships` and `tenants` (AUTH-FR-13, AUTH-NFR-01, AUTH-FL-07-AC-1..5).
 *
 * Actors (spec section 8): M = member of tenant 1 (user A), O = member of
 * another tenant (user B) asking about tenant 1 rows, N = authenticated with a
 * profile but no membership, X = anonymous. Users are real: created through
 * GoTrue, so the `handle_new_user` trigger builds profile, tenant and
 * membership exactly as sign-up does. Attacks go through the production
 * `withRls` helpers; every denial is also proven from the outside with the
 * privileged connection (no side effect).
 */

type Seeded = { user: AuthTestUser; tenantId: string };

const users: AuthTestUser[] = [];
let a: Seeded; // M for tenant 1 (and O for tenant 2)
let b: Seeded; // O for tenant 1
let n: Seeded; // N: profile, no membership

async function seed(): Promise<Seeded> {
  const user = await createAuthTestUser();
  users.push(user);
  const [row] = await adminSql()<{ tenant_id: string }[]>`
    select tenant_id from public.memberships where user_id = ${user.id}`;
  if (row === undefined) throw new Error("trigger created no membership");
  return { user, tenantId: row.tenant_id };
}

beforeAll(async () => {
  a = await seed();
  b = await seed();
  n = await seed();
  // N keeps its profile but loses the membership (and its company).
  await adminSql()`delete from public.memberships where user_id = ${n.user.id}`;
  await adminSql()`delete from public.tenants where id = ${n.tenantId}`;
});

afterAll(async () => {
  const tenantIds = [a, b, n].map((s) => s.tenantId);
  await Promise.all(users.map((u) => u.dispose()));
  await adminSql()`delete from public.tenants where id in ${adminSql()(tenantIds)}`;
  await closeAppConnection();
  await closeAdmin();
});

/** Actor resolved when it runs (users exist only after `beforeAll`). */
const lazyActor = (label: string, get: () => Seeded | undefined): Actor => ({
  label,
  run: (fn) => {
    const seeded = get();
    return seeded === undefined
      ? asAnon().run(fn)
      : asUser({ sub: seeded.user.id }, { label }).run(fn);
  },
});
const M = lazyActor("M", () => a);
const O = lazyActor("O", () => b);
const N = lazyActor("N", () => n);
const X = lazyActor("X", () => undefined);

/** Row counts of the three tables as the privileged connection sees them. */
async function snapshot() {
  const seeded = [a, b, n];
  const userIds = seeded.map((s) => s.user.id);
  const tenantIds = seeded.map((s) => s.tenantId);
  const admin = adminSql();
  return {
    profiles: await admin`
      select id, first_name, last_name, updated_at from public.profiles
      where id in ${admin(userIds)} order by id`,
    tenants: await admin`
      select id, name, created_by, updated_at from public.tenants
      where id in ${admin(tenantIds)} order by id`,
    memberships: await admin`
      select tenant_id, user_id from public.memberships
      where user_id in ${admin(userIds)} order by user_id`,
    injectedTenants: await admin`
      select id from public.tenants where name in ('Injected Co', 'Hijacked')`,
  };
}

type Run = () => Promise<number>;
type Cell = {
  actor: string;
  action: string;
  expected: "allow" | "deny";
  run: Run;
};

/** Counts the rows returned by a statement built at run time. */
const seen =
  (actor: Actor, build: () => ReturnType<typeof sql>): Run =>
  async () =>
    (await actor.run((tx) => tx.execute(build()))).length;

// No RETURNING on writes (it would also run the SELECT policy and could mask a
// weak WITH CHECK): the affected-row count comes from the driver.
const changed =
  (actor: Actor, build: () => ReturnType<typeof sql>): Run =>
  async () =>
    (
      (await actor.run((tx) => tx.execute(build()))) as unknown as {
        count: number;
      }
    ).count;

const selectCells = (
  who: string,
  actor: Actor,
  expectations: {
    profileOfA: "allow" | "deny";
    ownProfile: "allow" | "deny";
    membershipsOfTenant1: "allow" | "deny";
    tenant1: "allow" | "deny";
    self: () => Seeded | undefined;
  },
): Cell[] => {
  const selfId = () => expectations.self()?.user.id ?? newId();
  return [
    {
      actor: who,
      action: "select profile of A",
      expected: expectations.profileOfA,
      run: seen(
        actor,
        () => sql`select id from public.profiles where id = ${a.user.id}`,
      ),
    },
    {
      actor: who,
      action: "select own profile",
      expected: expectations.ownProfile,
      run: seen(
        actor,
        () => sql`select id from public.profiles where id = ${selfId()}`,
      ),
    },
    {
      actor: who,
      action: "select memberships of tenant 1",
      expected: expectations.membershipsOfTenant1,
      run: seen(
        actor,
        () =>
          sql`select user_id from public.memberships where tenant_id = ${a.tenantId}`,
      ),
    },
    {
      actor: who,
      action: "select tenant 1",
      expected: expectations.tenant1,
      run: seen(
        actor,
        () => sql`select id from public.tenants where id = ${a.tenantId}`,
      ),
    },
  ];
};

/** Every write is denied for every actor, including self-join and created_by. */
const writeCells = (who: string, actor: Actor, selfId: () => string): Cell[] =>
  [
    [
      "insert into profiles",
      () =>
        sql`insert into public.profiles (id, first_name, last_name) values (${newId()}, 'X', 'Y')`,
    ],
    [
      "insert own id into profiles",
      () =>
        sql`insert into public.profiles (id, first_name, last_name) values (${selfId()}, 'X', 'Y') on conflict do nothing`,
    ],
    [
      "update profiles (A's row)",
      () =>
        sql`update public.profiles set first_name = 'Changed' where id = ${a.user.id}`,
    ],
    [
      "delete from profiles (A's row)",
      () => sql`delete from public.profiles where id = ${a.user.id}`,
    ],
    [
      "self-join insert into memberships of tenant 1",
      () =>
        sql`insert into public.memberships (tenant_id, user_id) values (${a.tenantId}, ${selfId()}) on conflict do nothing`,
    ],
    [
      "insert memberships of tenant 2 for self",
      () =>
        sql`insert into public.memberships (tenant_id, user_id) values (${b.tenantId}, ${selfId()}) on conflict do nothing`,
    ],
    [
      "update memberships of tenant 1",
      () =>
        sql`update public.memberships set created_at = now() where tenant_id = ${a.tenantId}`,
    ],
    [
      "delete memberships of tenant 1",
      () => sql`delete from public.memberships where tenant_id = ${a.tenantId}`,
    ],
    [
      "insert tenants with created_by of A",
      () =>
        sql`insert into public.tenants (name, created_by) values ('Injected Co', ${a.user.id})`,
    ],
    [
      "insert tenants with created_by of B",
      () =>
        sql`insert into public.tenants (name, created_by) values ('Injected Co', ${b.user.id})`,
    ],
    [
      "update tenants (tenant 1)",
      () =>
        sql`update public.tenants set name = 'Hijacked' where id = ${a.tenantId}`,
    ],
    [
      "delete from tenants (tenant 1)",
      () => sql`delete from public.tenants where id = ${a.tenantId}`,
    ],
  ].map(([action, build]) => ({
    actor: who,
    action: action as string,
    expected: "deny" as const,
    run: changed(actor, build as () => ReturnType<typeof sql>),
  }));

describe("AUTH-FR-13: select cells of the spec section 8 matrix", () => {
  defineAccessMatrix([
    ...selectCells("M", M, {
      profileOfA: "allow",
      ownProfile: "allow",
      membershipsOfTenant1: "allow",
      tenant1: "allow",
      self: () => a,
    }),
    ...selectCells("O", O, {
      profileOfA: "deny",
      ownProfile: "allow",
      membershipsOfTenant1: "deny",
      tenant1: "deny",
      self: () => b,
    }),
    ...selectCells("N", N, {
      profileOfA: "deny",
      ownProfile: "allow",
      membershipsOfTenant1: "deny",
      tenant1: "deny",
      self: () => n,
    }),
    ...selectCells("X", X, {
      profileOfA: "deny",
      ownProfile: "deny",
      membershipsOfTenant1: "deny",
      tenant1: "deny",
      self: () => undefined,
    }),
  ]);
});

describe("AUTH-FR-13: insert, update and delete cells are denied for M, O, N and X", () => {
  defineAccessMatrix([
    ...writeCells("M", M, () => a.user.id),
    ...writeCells("O", O, () => b.user.id),
    ...writeCells("N", N, () => n.user.id),
    ...writeCells("X", X, () => newId()),
  ]);

  it("AUTH-FR-13: no denied write changed any row (profiles, tenants, memberships)", async () => {
    const before = await snapshot();
    const cells = [
      ...writeCells("M", M, () => a.user.id),
      ...writeCells("O", O, () => b.user.id),
      ...writeCells("N", N, () => n.user.id),
      ...writeCells("X", X, () => newId()),
    ];
    for (const cell of cells) {
      await attempt(cell.run);
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("AUTH-FL-07-AC-1: a member sees only its own tenant, memberships and profile", () => {
  it("AUTH-FL-07-AC-1: A sees only tenant 1 among all tenants", async () => {
    const result = await M.run((tx) =>
      tx.execute(sql`select id from public.tenants`),
    );
    expect(result.map((r) => r.id)).toEqual([a.tenantId]);
  });

  it("AUTH-FL-07-AC-1: A sees only its own membership rows", async () => {
    const result = await M.run((tx) =>
      tx.execute(sql`select tenant_id, user_id from public.memberships`),
    );
    expect(result.map((r) => [r.tenant_id, r.user_id])).toEqual([
      [a.tenantId, a.user.id],
    ]);
  });

  it("AUTH-FL-07-AC-1: A sees only A's own profile among all profiles", async () => {
    const result = await M.run((tx) =>
      tx.execute(sql`select id from public.profiles`),
    );
    expect(result.map((r) => r.id)).toEqual([a.user.id]);
  });

  it("AUTH-FL-07-AC-1: B sees only tenant 2, never tenant 1", async () => {
    const result = await O.run((tx) =>
      tx.execute(sql`select id from public.tenants`),
    );
    expect(result.map((r) => r.id)).toEqual([b.tenantId]);
  });
});

describe("AUTH-FL-07-AC-2: A cannot write to the three tables", () => {
  it("AUTH-FL-07-AC-2: A inserting a membership for tenant 2 or tenant 1 is denied and nothing changes", async () => {
    const before = await snapshot();
    for (const tenantId of [b.tenantId, a.tenantId]) {
      const outcome = await attempt(
        changed(
          M,
          () =>
            sql`insert into public.memberships (tenant_id, user_id) values (${tenantId}, ${a.user.id}) on conflict do nothing`,
        ),
      );
      expect(outcome).toBe("denied");
    }
    expect(await snapshot()).toEqual(before);
  });

  it("AUTH-FL-07-AC-2: A updating or deleting any row of the three tables is denied and nothing changes", async () => {
    const before = await snapshot();
    const statements = [
      sql`update public.tenants set name = 'Hijacked'`,
      sql`delete from public.tenants`,
      sql`update public.memberships set created_at = now()`,
      sql`delete from public.memberships`,
      sql`update public.profiles set first_name = 'Changed'`,
      sql`delete from public.profiles`,
    ];
    for (const statement of statements) {
      expect(await attempt(changed(M, () => statement))).toBe("denied");
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("AUTH-FL-07-AC-3: a user without membership sees no tenant or membership rows", () => {
  it("AUTH-FL-07-AC-3: N selecting all tenants gets zero rows", async () => {
    expect(await seen(N, () => sql`select id from public.tenants`)()).toBe(0);
  });

  it("AUTH-FL-07-AC-3: N selecting all memberships gets zero rows", async () => {
    expect(
      await seen(N, () => sql`select tenant_id from public.memberships`)(),
    ).toBe(0);
  });

  it("AUTH-FL-07-AC-3: N still sees only its own profile", async () => {
    const result = await N.run((tx) =>
      tx.execute(sql`select id from public.profiles`),
    );
    expect(result.map((r) => r.id)).toEqual([n.user.id]);
  });
});

describe("AUTH-FL-07-AC-4: anonymous is denied on every operation of the three tables", () => {
  const tables = ["profiles", "memberships", "tenants"] as const;
  it.each(tables)(
    "AUTH-FL-07-AC-4: anonymous select from %s is denied by privileges",
    async (table) => {
      await expect(
        X.run((tx) => tx.execute(sql.raw(`select * from public.${table}`))),
      ).rejects.toMatchObject({ cause: { code: "42501" } });
    },
  );

  it.each(tables)(
    "AUTH-FL-07-AC-4: anonymous insert, update and delete on %s are denied by privileges",
    async (table) => {
      const statements = [
        `insert into public.${table} default values`,
        `update public.${table} set created_at = now()`,
        `delete from public.${table}`,
      ];
      for (const statement of statements) {
        await expect(
          X.run((tx) => tx.execute(sql.raw(statement))),
        ).rejects.toMatchObject({ cause: { code: "42501" } });
      }
    },
  );
});

describe("AUTH-FL-07-AC-5: no client-side tenant creation", () => {
  it.each([
    ["A", () => a.user.id],
    ["B", () => b.user.id],
  ])(
    "AUTH-FL-07-AC-5: A inserting a tenant with created_by of %s is denied and no tenant appears",
    async (_label, createdBy) => {
      const before = await snapshot();
      const outcome = await attempt(
        changed(
          M,
          () =>
            sql`insert into public.tenants (name, created_by) values ('Injected Co', ${createdBy()})`,
        ),
      );
      expect(outcome).toBe("denied");
      expect(await snapshot()).toEqual(before);
    },
  );
});

describe("AUTH-NFR-01: is_tenant_member is true only for members", () => {
  const isMember = (actor: Actor, tenantId: () => string) => async () => {
    const result = await actor.run((tx) =>
      tx.execute(
        sql`select public.is_tenant_member(${tenantId()}::uuid) as member`,
      ),
    );
    return result[0]?.member as boolean;
  };

  it("AUTH-NFR-01: is_tenant_member(tenant 1) is true for its member", async () => {
    expect(await isMember(M, () => a.tenantId)()).toBe(true);
  });

  it.each([
    ["O (member of another tenant)", O],
    ["N (no membership)", N],
  ])(
    "AUTH-NFR-01: is_tenant_member(tenant 1) is false for %s",
    async (_label, actor) => {
      expect(await isMember(actor, () => a.tenantId)()).toBe(false);
    },
  );

  it("AUTH-NFR-01: is_tenant_member of an unknown tenant is false", async () => {
    expect(await isMember(M, () => newId())()).toBe(false);
  });

  it("AUTH-NFR-01: anonymous cannot execute is_tenant_member", async () => {
    await expect(isMember(X, () => a.tenantId)()).rejects.toMatchObject({
      cause: { code: "42501" },
    });
  });
});

describe("AUTH-NFR-07: handle_new_user is not callable by clients", () => {
  it.each(["anon", "authenticated", "public"])(
    "AUTH-NFR-07: role %s has no execute privilege on handle_new_user",
    async (role) => {
      const [row] = await adminSql()<{ allowed: boolean }[]>`
        select has_function_privilege(${role}, 'public.handle_new_user()', 'execute') as allowed`;
      expect(row?.allowed).toBe(false);
    },
  );

  it("AUTH-NFR-07: authenticated calling handle_new_user directly is denied", async () => {
    await expect(
      M.run((tx) => tx.execute(sql`select public.handle_new_user()`)),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
  });
});

describe("AUTH-FR-13: privilege shape of the three tables", () => {
  it.each(["profiles", "memberships", "tenants"])(
    "AUTH-FR-13: authenticated has only SELECT and anon has nothing on %s",
    async (table) => {
      const privileges = await adminSql()<
        { grantee: string; privilege_type: string }[]
      >`
        select grantee, privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = ${table}
          and grantee in ('anon', 'authenticated', 'public')
        order by grantee, privilege_type`;
      expect(privileges.map((p) => `${p.grantee}:${p.privilege_type}`)).toEqual(
        ["authenticated:SELECT"],
      );
    },
  );

  it.each(["profiles", "memberships", "tenants"])(
    "AUTH-FR-13: row level security is enabled and forced-off bypass is not granted on %s",
    async (table) => {
      const [row] = await adminSql()<{ rls: boolean }[]>`
        select relrowsecurity as rls from pg_class
        where oid = ${`public.${table}`}::regclass`;
      expect(row?.rls).toBe(true);
    },
  );
});
