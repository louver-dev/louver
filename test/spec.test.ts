import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";

import { repositoryRoot } from "./setup/fixture-project.ts";

layer(NodeServices.layer)("Spock models", (it) => {
  it.effect("each describe code that a test compares with them", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* repositoryRoot;

      const models = yield* fs.glob("spec/**/*.spock", { root });

      const tests = yield* fs.glob(
        "{apps,packages}/*/test/**/*.integration.test.ts",
        { root }
      );

      const sources = yield* Effect.forEach(
        tests,
        (test) => fs.readFileString(path.join(root, test)),
        { concurrency: 8 }
      );

      const untested = models.filter(
        (model) =>
          !sources.some((source) => source.includes(`toConformTo("${model}"`))
      );

      assert.isNotEmpty(models);
      assert.deepStrictEqual(untested, []);
    })
  );
});
