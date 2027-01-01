import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient";
import { layer, layerFromFile } from "@louver/db/bun";
import * as Cause from "effect/Cause";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { scenarios } from "#test/scenarios.ts";
import { hearsOtherConnections } from "#test/scenarios/other-connections.ts";
import { startsTogetherAndAgain } from "#test/scenarios/starts.ts";

import { sqliteMigrations } from "./sqlite-migrations.ts";

const filename = process.argv.at(-1) ?? "";

const encodeFailures = Schema.encodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String))
);

const tests: Readonly<Record<string, Effect.Effect<void, unknown>>> = {
  ...Record.map(
    scenarios,
    Effect.provide(
      layer.pipe(Layer.provideMerge(SqliteClient.layer({ filename })))
    )
  ),
  "starts together and again on its data": startsTogetherAndAgain(
    layerFromFile(filename)
  ),
  "hears commits of other connections, but not its own": hearsOtherConnections(
    layerFromFile(`${filename}-${process.pid}`)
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

  const report = yield* encodeFailures(outcomes);

  yield* Console.log(report);
});

NodeRuntime.runMain(program);
