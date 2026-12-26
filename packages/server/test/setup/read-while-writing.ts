import { Database } from "@louver/db/database";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";

/** Reads again and again while somebody else changes the rows without a pause. Each write is one transaction and gets the next number. */
export const readWhileWriting = Effect.fnUntraced(function* <A, E, R, B, F, S>(
  read: Effect.Effect<A, E, R>,
  write: (count: number) => Effect.Effect<B, F, S>
) {
  const { transaction } = yield* Database;
  const count = yield* Ref.make(1);

  const writeNext = count.pipe(
    Ref.getAndUpdate(Num.increment),
    Effect.flatMap(write),
    transaction
  );

  yield* writeNext;

  yield* Effect.raceFirst(
    Effect.forever(writeNext),
    Effect.repeat(read, { times: 20 })
  );
});
