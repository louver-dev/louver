import { assert, layer as withLayer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";

import { sqliteMigrations } from "#test/setup/sqlite-migrations.ts";
import { Workerd } from "#test/setup/workerd.ts";

import { scenarios } from "./scenarios.ts";

const tests = [
  ...Record.keys(scenarios),
  ...Record.keys(sqliteMigrations),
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

        const failure = yield* run(test);

        assert.strictEqual(failure, "");
      })
    );

    it.effect("objects of one process start at the same time", () =>
      Effect.gen(function* () {
        const run = yield* Workerd;

        const failures = yield* Effect.forEach(
          Record.keys(scenarios),
          (test) => run(test),
          {
            concurrency: "unbounded",
          }
        );

        assert.strictEqual(Arr.join(failures, ""), "");
      })
    );
  }
);
