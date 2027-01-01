import { layerFromFile } from "@louver/db/test-node";
import { executeInFile, newFile } from "@louver/db/test-sqlite";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

const decodePlan = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Struct({ detail: Schema.String }))
);

/** Runs `prepare` on a new SQLite database, and adds to each of its statements the `plan`: the steps with which SQLite runs it. */
export const withPlans = Effect.fnUntraced(function* <
  Query extends { readonly statement: string },
  E,
  R,
>(prepare: Effect.Effect<readonly Query[], E, R>) {
  const file = yield* newFile;
  const queries = yield* Effect.provide(prepare, layerFromFile(file));

  return yield* Effect.forEach(
    queries,
    (query) =>
      executeInFile(file, `EXPLAIN QUERY PLAN ${query.statement}`).pipe(
        Effect.flatMap(decodePlan),
        Effect.map((rows) =>
          Struct.assign(query, { plan: Arr.map(rows, ({ detail }) => detail) })
        )
      ),
    { concurrency: 1 }
  );
});
