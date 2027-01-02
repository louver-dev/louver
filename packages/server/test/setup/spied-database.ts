import { vi } from "@effect/vitest";
import { Database } from "@louver/db/database";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** Counts the `snapshots` and `queries` of the services that `provideTo` builds. `together` has the number of queries in each finished snapshot. */
export const spyOnDatabase = Effect.map(Database, (db) => {
  const together: number[] = [];

  const database = {
    ...db,
    snapshot: <A, E, R>(reads: Effect.Effect<A, E, R>) =>
      db.snapshot(
        Effect.gen(function* () {
          const before = queries.mock.calls.length;
          const answer = yield* reads;

          together.push(queries.mock.calls.length - before);

          return answer;
        })
      ),
  };

  const queries = vi.spyOn(database, "select");

  return {
    provideTo: <A, E, R>(service: Layer.Layer<A, E, R>) =>
      Effect.provide(
        service.pipe(Layer.provide(Layer.succeed(Database, database))),
        { local: true }
      ),
    snapshots: vi.spyOn(database, "snapshot"),
    queries,
    together,
  };
});
