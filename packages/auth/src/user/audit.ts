import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { UserNames, databaseAudit } from "@louver/server/audit";
import { inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";

import { AuthTables } from "#auth/auth-tables.ts";

const mostIdsInQuery = 100;

const userNames = Layer.effect(
  UserNames,
  Effect.gen(function* () {
    const db = yield* Database;
    const { users } = yield* AuthTables;

    return (ids: readonly string[]) =>
      Effect.forEach(
        Fn.pipe(
          ids,
          Arr.map((id) => UserIdSchema.make(id)),
          Arr.chunksOf(mostIdsInQuery)
        ),
        (some) =>
          db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(inArray(users.id, some)),
        { concurrency: 4 }
      ).pipe(
        Effect.map(
          (found) =>
            new Map(
              Arr.map(Arr.flatten(found), ({ id, name }) => [id, name] as const)
            )
        ),
        Effect.orDie
      );
  })
).pipe(Layer.provide(AuthTables.layer));

/** Records each change together with the names of the users who made it and whom it is about. The log keeps these names after somebody removes the users. Services that show who did something also find the names. */
export const auditWithNames = databaseAudit.pipe(Layer.provideMerge(userNames));
