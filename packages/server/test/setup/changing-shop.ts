import { assert } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { readWhileWriting } from "./read-while-writing.ts";
import {
  createShop,
  createTesters,
  serveFirst,
  serving,
  servingSegment,
  withMembers,
} from "./shop.ts";

/** Reads the flags of a shop again and again while each write puts the next number into the tags of its flag, the key of production, and the actor of the last change there. */
export const readChangingShop = Effect.fnUntraced(function* <A, E, R>(
  read: (
    flags: Flags["Service"],
    projectId: Effect.Success<typeof createShop>["projectId"]
  ) => Effect.Effect<A, E, R>
) {
  const db = yield* Database;
  const { environments, flagRevisions } = db.tables;
  const flags = yield* Flags;
  const { inProduction, projectId } = yield* createShop;

  yield* serveFirst(inProduction, "on");

  yield* readWhileWriting(
    read(flags, projectId),
    Effect.fnUntraced(function* (count) {
      const next = String(count);

      yield* db
        .update(db.tables.flags)
        .set({ tags: [next] })
        .where(eq(db.tables.flags.id, inProduction.flagId));

      yield* db
        .update(flagRevisions)
        .set({ actorId: next })
        .where(eq(flagRevisions.environmentId, inProduction.environmentId));

      yield* db
        .update(environments)
        .set({ key: EntityKeySchema.make(next) })
        .where(eq(environments.id, inProduction.environmentId));
    })
  );
});

/** Reads the testers again and again while each write either puts "ada" into the segment that gets the variant "beta", or empties the segment and gives "beta" to everybody. */
export const readChangingTesters = Effect.fnUntraced(function* <A, E, R>(
  read: (
    flags: Flags["Service"],
    ref: Effect.Success<typeof createTesters>["inProduction"]
  ) => Effect.Effect<A, E, R>
) {
  const db = yield* Database;
  const { flagRevisions, segmentRevisions } = db.tables;
  const flags = yield* Flags;
  const segments = yield* Segments;
  const { inProduction, segmentInProduction } = yield* createTesters;
  const { environmentId } = inProduction;

  yield* serveFirst(inProduction, "beta");

  yield* segments.saveConfig({
    ...segmentInProduction,
    config: withMembers(),
    expectedRevision: 0,
  });

  yield* readWhileWriting(
    read(flags, inProduction),
    Effect.fnUntraced(function* (count) {
      const isUsed = count % 2 === 0;

      const ofSegment = yield* db
        .update(segmentRevisions)
        .set({ config: isUsed ? withMembers("ada") : withMembers() })
        .where(eq(segmentRevisions.environmentId, environmentId))
        .returning();

      const ofFlag = yield* db
        .update(flagRevisions)
        .set({ config: isUsed ? servingSegment("testers") : serving("beta") })
        .where(eq(flagRevisions.environmentId, environmentId))
        .returning();

      assert.deepStrictEqual([ofSegment.length, ofFlag.length], [1, 1]);
    })
  );
});
