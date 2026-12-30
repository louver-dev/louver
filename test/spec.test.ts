import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Str from "effect/String";

import { repositoryRoot } from "#test/setup/fixture-project.ts";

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

      const untested = Arr.filter(
        models,
        (model) =>
          !Arr.some(sources, (source) =>
            Str.includes(source, `toConformTo("${model}"`)
          )
      );

      assert.isNotEmpty(models);

      assert.deepStrictEqual(untested, []);
    })
  );
});
