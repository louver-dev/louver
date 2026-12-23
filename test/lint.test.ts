import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";

import { repositoryRoot, writeProject } from "./setup/fixture-project.ts";

const effectImport =
  'import * as Effect from "effect/Effect";\n\nexport const one = Effect.succeed(1);\n';

const floatingEffect =
  'import * as Effect from "effect/Effect";\n\nEffect.succeed(1);\n\nexport const one = 1;\n';

const asyncFunction =
  "export const read = async (load: () => Promise<string>) => {\n  const text = await load();\n\n  return text.trim();\n};\n";

const files = {
  "packages/core/src/async-function.ts": asyncFunction,
  "packages/core/src/effect-import.ts": effectImport,
  "packages/server/src/async-function.ts": asyncFunction,
  "packages/server/src/effect-import.ts": effectImport,
  "packages/server/src/floating-effect.ts": floatingEffect,
};

const cases = {
  "packages/core/src/async-function.ts": [],
  "packages/core/src/effect-import.ts": ["eslint(no-restricted-imports)"],
  "packages/server/src/async-function.ts": ["effecttsgo(async-function)"],
  "packages/server/src/effect-import.ts": [],
  "packages/server/src/floating-effect.ts": ["effecttsgo(floating-effect)"],
} satisfies Record<keyof typeof files, readonly string[]>;

const ReportSchema = Schema.Struct({
  diagnostics: Schema.Array(
    Schema.Struct({ code: Schema.String, filename: Schema.String })
  ),
});

const lintFixtures = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = yield* repositoryRoot;
  const project = yield* writeProject(files);

  yield* Effect.forEach(
    [
      "lint",
      "package.json",
      "tsconfig.base.json",
      "tsconfig.json",
      "vite.config.ts",
    ],
    (entry) => fs.copy(path.join(root, entry), path.join(project, entry)),
    { concurrency: "unbounded", discard: true }
  );
  yield* fs.symlink(
    path.join(root, "node_modules"),
    path.join(project, "node_modules")
  );

  const output = yield* spawner.string(
    ChildProcess.make(
      path.join(root, "node_modules/.bin/vp"),
      ["lint", "--format", "json", "apps", "packages"],
      { cwd: project }
    )
  );

  return yield* Schema.decodeEffect(Schema.fromJsonString(ReportSchema))(
    output
  );
}).pipe(Effect.scoped);

class Report extends Context.Service<Report>()(
  "louver-monorepo/test/lint.test/Report",
  { make: lintFixtures }
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(NodeServices.layer)
  );
}

layer(Report.layer)("lint zones", (it) => {
  it.effect.each(Object.entries(cases))(
    "%s reports exactly its rules",
    ([file, expected]) =>
      Effect.gen(function* () {
        const { diagnostics } = yield* Report;

        const found = diagnostics
          .filter(({ filename }) => filename === file)
          .map(({ code }) => code);

        assert.deepStrictEqual(found, expected);
      })
  );
});
