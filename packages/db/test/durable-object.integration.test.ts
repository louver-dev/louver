import { assert, layer as withLayer } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { scenarios } from "./setup/scenarios.ts";
import { sqliteMigrations } from "./setup/sqlite-migrations.ts";
import { Workerd } from "./setup/workerd.ts";

const tests = [
  ...Object.keys(scenarios),
  ...Object.keys(sqliteMigrations),
  "a failed start next to a good one loses no rows",
  "starts together and again on its data",
];

const entry = `${import.meta.dirname}/setup/durable-object.ts`;

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "Durable Object",
  (it) => {
    it.effect.each(tests)("%s", (test) =>
      Effect.gen(function* () {
        const run = yield* Workerd;

        assert.strictEqual(yield* run(test), "");
      })
    );

    it.effect("objects of one process start at the same time", () =>
      Effect.gen(function* () {
        const run = yield* Workerd;

        const failures = yield* Effect.forEach(Object.keys(scenarios), run, {
          concurrency: "unbounded",
        });

        assert.strictEqual(failures.join(""), "");
      })
    );
  }
);
