import { Database } from "@louver/db/database";
import { Segments } from "@louver/server/segments";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";

import { createTesters, serveFirst, withMembers } from "./shop.ts";

/** Reads again and again while somebody else changes the rows without a pause. Each write is one transaction and gets the next number. */
export const readWhileWriting = Effect.fnUntraced(function* <A, E, R, B, F, S>(
  read: Effect.Effect<A, E, R>,
  write: (count: number) => Effect.Effect<B, F, S>
) {
  const db = yield* Database;
  const count = yield* Ref.make(1);

  const writeNext = count.pipe(
    Ref.getAndUpdate(Num.increment),
    Effect.flatMap(write),
    db.transaction
  );

  yield* writeNext;

  yield* Effect.raceFirst(
    Effect.forever(writeNext),
    Effect.repeat(read, { times: 20 })
  );
});

/** Testers with the first configurations in production: the segment has the member "ada", and the flag does not use it. */
export const createSavedTesters = Effect.gen(function* () {
  const segments = yield* Segments;
  const shop = yield* createTesters;

  yield* serveFirst(shop.inProduction, "on");

  yield* segments.saveConfig({
    ...shop.segmentInProduction,
    config: withMembers("ada"),
    expectedRevision: 0,
  });

  return shop;
});
