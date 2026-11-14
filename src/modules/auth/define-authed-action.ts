import "server-only";

import type { z } from "zod";

import { defineAction } from "@/lib/action";
import { forbiddenError, type Result } from "@/lib/errors";

import { getUser } from "./get-user";
import type { VerifiedContext } from "./verified-context";

const NOT_SIGNED_IN_MESSAGE = "You need to log in to do this.";

type DefineAuthedActionConfig<Schema extends z.ZodType, Output> = {
  /** Stable action name, used as the `action` log field. */
  readonly name: string;
  readonly schema: Schema;
  readonly handler: (
    input: z.output<Schema>,
    context: VerifiedContext,
  ) => Promise<Output>;
};

/**
 * `defineAction` plus authentication (AUTH-FR-06, ADR 0015, ADR 0018): the
 * handler runs only with a session validated by `getUser()` and receives the
 * `VerifiedContext`.
 *
 * - No session: returns `{ ok: false, error: { type: "forbidden" } }`.
 * - Auth unreachable: not "forbidden" (the user may well be signed in); the
 *   wrapper reports it as `unexpected` with a `ref`, like any server failure.
 *
 * The session is checked after input validation, because it is resolved
 * inside the wrapped handler; invalid input therefore returns `validation`
 * first, which reveals nothing about any data.
 */
export function defineAuthedAction<Schema extends z.ZodType, Output>(
  config: DefineAuthedActionConfig<Schema, Output>,
): (input: unknown) => Promise<Result<Output>> {
  const { name, schema, handler } = config;

  return defineAction({
    name,
    schema,
    handler: async (input) => {
      const outcome = await getUser();
      switch (outcome.status) {
        case "authenticated":
          return handler(input, outcome.context);
        case "no_session":
          throw forbiddenError(NOT_SIGNED_IN_MESSAGE);
        case "auth_unreachable":
          throw new Error("Supabase Auth is unreachable.");
        default: {
          const unreachable: never = outcome;
          return unreachable;
        }
      }
    },
  });
}
