import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient";
import { layer, layerFromFile } from "@louver/db/bun";
import { Cause, Console, Effect, Exit, Layer, Record, Schema } from "effect";

import { scenarios } from "./scenarios.ts";
import { sqliteMigrations } from "./sqlite-migrations.ts";
import { startsTogetherAndAgain } from "./starts.ts";

const filename = process.argv.at(-1) ?? "";

const encodeFailures = Schema.encodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String))
);

const tests: Readonly<Record<string, Effect.Effect<void, unknown>>> = {
  ...Record.map(
    scenarios,
    Effect.provide(layer.pipe(Layer.provide(SqliteClient.layer({ filename }))))
  ),
  "starts together and again on its data": startsTogetherAndAgain(
    layerFromFile(filename)
  ),
  ...Record.map(
    sqliteMigrations,
    Effect.provide(SqliteClient.layer({ filename: ":memory:" }))
  ),
};

const program = Effect.gen(function* () {
  const exits = yield* Effect.all(Record.map(tests, Effect.exit), {
    concurrency: 1,
  });

  const outcomes = Record.map(exits, (exit) =>
    Exit.isSuccess(exit) ? "passed" : Cause.pretty(exit.cause)
  );

  yield* Console.log(yield* encodeFailures(outcomes));
});

await Effect.runPromise(program);
