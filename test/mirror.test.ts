import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Order from "effect/Order";
import * as Path from "effect/Path";

import { repositoryRoot, writeProject } from "#test/setup/fixture-project.ts";

const testFile =
  /^(?<workspace>.+?)\/test\/(?<name>.+?)(?:\.(?:browser|integration|isolated))?\.test\.tsx?$/u;

const findStrayTests = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const exercisesModule = Effect.fnUntraced(function* (test: string) {
    const { name = "", workspace = "" } = testFile.exec(test)?.groups ?? {};
    const src = path.join(root, workspace, "src");
    const hasSrc = yield* fs.exists(src);
    const module = path.join(hasSrc ? src : path.join(root, workspace), name);

    const modules = Arr.flatMap([module, path.dirname(module)], (file) => [
      `${file}.ts`,
      `${file}.tsx`,
    ]);

    const folders = Arr.filter(
      [module, path.dirname(module)],
      (folder) => folder !== path.join(root, workspace)
    );

    const found = yield* Effect.forEach(
      hasSrc ? modules : [...folders, ...modules],
      (file) => fs.exists(file),
      { concurrency: "unbounded" }
    );

    return found.includes(true);
  });

  const tests = yield* fs.glob(
    "{apps/*,infra,packages/*}/test/**/*.test.{ts,tsx}",
    { root }
  );

  const strays = yield* Effect.filter(
    tests,
    (test) => Effect.map(exercisesModule(test), (isMirrored) => !isMirrored),
    { concurrency: 8 }
  );

  return { strays: Arr.sort(strays, Order.String), tests };
});

layer(NodeServices.layer)("tests", (it) => {
  it.effect("have the path of the module that they exercise", () =>
    Effect.gen(function* () {
      const root = yield* repositoryRoot;
      const { strays, tests } = yield* findStrayTests(root);

      assert.isNotEmpty(tests);

      assert.deepStrictEqual(strays, []);
    })
  );

  it.effect("are found at any other path", () =>
    Effect.gen(function* () {
      const project = yield* writeProject({
        "infra/docker/Dockerfile": "",
        "infra/test/docker.integration.test.ts": "",
        "infra/test/docker/proxy.integration.test.ts": "",
        "infra/test/proxy.integration.test.ts": "",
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
        "infra/test/proxy.integration.test.ts",
        "packages/flags/test/flag.test.ts",
        "packages/flags/test/flag/history.test.ts",
        "packages/flags/test/flags.integration.test.ts",
      ]);
    })
  );
});
