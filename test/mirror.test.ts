import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { repositoryRoot, writeProject } from "./setup/fixture-project.ts";

const testFile =
  /^(?:(?<workspace>.+?)\/)?test\/(?<name>.+?)(?:\.integration)?\.test\.tsx?$/u;

const findStrayTests = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const exercisesModule = Effect.fnUntraced(function* (test: string) {
    const { name = "", workspace = "" } = testFile.exec(test)?.groups ?? {};
    const src = path.join(root, workspace, "src");
    const hasSrc = yield* fs.exists(src);
    const module = path.join(hasSrc ? src : path.join(root, workspace), name);

    const modules = [module, path.dirname(module)].flatMap((file) => [
      `${file}.ts`,
      `${file}.tsx`,
    ]);

    const found = yield* Effect.forEach(
      hasSrc ? modules : [module, ...modules],
      (file) => fs.exists(file),
      { concurrency: "unbounded" }
    );

    return found.includes(true);
  });

  const tests = yield* fs.glob(
    [
      "{apps/*,infra,packages/*}/test/**/*.test.{ts,tsx}",
      "test/*/**/*.test.ts",
    ],
    { root }
  );

  const strays = yield* Effect.filter(
    tests,
    (test) => Effect.map(exercisesModule(test), (isMirrored) => !isMirrored),
    { concurrency: 8 }
  );

  return { strays: strays.toSorted(), tests };
});

layer(NodeServices.layer)("tests", (it) => {
  it.effect("have the path of the module that they exercise", () =>
    Effect.gen(function* () {
      const { strays, tests } = yield* findStrayTests(yield* repositoryRoot);

      assert.isNotEmpty(tests);
      assert.deepStrictEqual(strays, []);
    })
  );

  it.effect("are found at any other path", () =>
    Effect.gen(function* () {
      const project = yield* writeProject({
        "lint/config.ts": "",
        "test/lint/config.test.ts": "",
        "test/nowhere/config.test.ts": "",
        "infra/docker/Dockerfile": "",
        "infra/test/docker.integration.test.ts": "",
        "packages/flags/src/flag/flags.ts": "",
        "packages/flags/src/provider.tsx": "",
        "packages/flags/test/flag.test.ts": "",
        "packages/flags/test/flag/flags.test.ts": "",
        "packages/flags/test/flag/flags/history.integration.test.ts": "",
        "packages/flags/test/flag/history.test.ts": "",
        "packages/flags/test/flags.integration.test.ts": "",
        "packages/flags/test/provider.test.tsx": "",
      });

      const { strays } = yield* findStrayTests(project);

      assert.deepStrictEqual(strays, [
        "packages/flags/test/flag.test.ts",
        "packages/flags/test/flag/history.test.ts",
        "packages/flags/test/flags.integration.test.ts",
        "test/nowhere/config.test.ts",
      ]);
    })
  );
});
