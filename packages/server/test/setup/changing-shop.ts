import { EntityKeySchema } from "@louver/contracts/key";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { readWhileWriting } from "./read-while-writing.ts";
import { createShop, serveFirst } from "./shop.ts";

/** Reads the flags of a shop again and again while each write puts the next number into the tags of its flag, the key of production, and the actor of the last change there. */
export const readChangingShop = Effect.fnUntraced(function* <A, E, R>(
  read: (
    flags: Flags["Service"],
    projectId: Effect.Success<typeof createShop>["projectId"]
  ) => Effect.Effect<A, E, R>
) {
  const { tables, update } = yield* Database;
  const flags = yield* Flags;
  const { inProduction, projectId } = yield* createShop;

  yield* serveFirst(inProduction, "on");

  yield* readWhileWriting(
    read(flags, projectId),
    Effect.fnUntraced(function* (count) {
      const next = String(count);

      yield* update(tables.flags).set({ tags: [next] });

      yield* update(tables.flagRevisions).set({ actorId: next });

      yield* update(tables.environments)
        .set({ key: EntityKeySchema.make(next) })
        .where(eq(tables.environments.id, inProduction.environmentId));
    })
  );
});
