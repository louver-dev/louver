import { fileURLToPath } from "node:url";

import { NodeServices } from "@effect/platform-node";
import { assert, layer as withLayer } from "@effect/vitest";
import { Effect, FileSystem, Path, Record, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { scenarios } from "./setup/scenarios.ts";
import { sqliteMigrations } from "./setup/sqlite-migrations.ts";

const decodeOutcomes = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String))
);

const allPassed = {
  ...Record.map({ ...scenarios, ...sqliteMigrations }, () => "passed"),
  "starts together and again on its data": "passed",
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
            "bun",
            [
              fileURLToPath(new URL("setup/bun.ts", import.meta.url)),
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
