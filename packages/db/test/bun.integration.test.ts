import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer as withLayer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { sqliteMigrations } from "#test/setup/sqlite-migrations.ts";

import { scenarios } from "./scenarios.ts";

const decodeOutcomes = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String))
);

const allPassed = {
  ...Record.map({ ...scenarios, ...sqliteMigrations }, () => "passed"),
  "starts together and again on its data": "passed",
  "hears commits of other connections, but not its own": "passed",
};

withLayer(NodeServices.layer, { excludeTestServices: true })("Bun", (it) => {
  it.effect("two processes pass every test at once on the same file", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const directory = yield* fs.makeTempDirectoryScoped();

      const run = spawner
        .string(
          ChildProcess.make(
            path.join(import.meta.dirname, "../node_modules/.bin/bun"),
            [
              path.join(import.meta.dirname, "setup/bun.ts"),
              path.join(directory, "louver.sqlite"),
            ],
            { stderr: "inherit" }
          )
        )
        .pipe(Effect.flatMap(decodeOutcomes));

      const outcomes = yield* Effect.all([run, run], {
        concurrency: "unbounded",
      });

      assert.deepStrictEqual(outcomes, [allPassed, allPassed]);
    })
  );
});
