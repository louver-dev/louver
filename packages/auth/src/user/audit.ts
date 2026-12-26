import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { UserNames, databaseAudit } from "@louver/server/audit";
import { inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "../auth-tables.ts";

const userNames = Layer.effect(
  UserNames,
  Effect.gen(function* () {
    const { select } = yield* Database;
    const { users } = yield* AuthTables;

    return (ids: readonly string[]) =>
      select({ id: users.id, name: users.name })
        .from(users)
        .where(
          inArray(
            users.id,
            Arr.map(ids, (id) => UserIdSchema.make(id))
          )
        )
        .pipe(
          Effect.map(
            (rows) => new Map(Arr.map(rows, ({ id, name }) => [id, name]))
          ),
          Effect.orDie
        );
  })
).pipe(Layer.provide(AuthTables.layer));

/** Records each change together with the names of the users who made it and whom it is about. The log keeps these names after somebody removes the users. */
export const auditWithNames = databaseAudit.pipe(Layer.provide(userNames));
