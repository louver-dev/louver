import { assert } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";

import { repositoryRoot } from "./fixture-project.ts";

const Json = Schema.fromJsonString(Schema.Unknown);

const Manifest = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({ publishConfig: Schema.Struct({ exports: Schema.Json }) }),
    [Schema.Record(Schema.String, Schema.Json)]
  )
);

/** Builds packages for npm into `folder`, each with the `package.json` that npm gets. */
export const packPackages = Effect.fnUntraced(function* (
  folder: string,
  names: readonly string[],
  args: readonly string[] = []
) {
  const path = yield* Path.Path;
  const files = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = yield* repositoryRoot;

  for (const name of names) {
    const exitCode = yield* spawner.exitCode(
      ChildProcess.make(
        path.join(root, "node_modules/.bin/vp"),
        [
          "pack",
          "--filter",
          `packages/${name}`,
          "--out-dir",
          path.join(folder, name, "dist"),
          ...args,
        ],
        { cwd: root }
      )
    );

    assert.strictEqual(Number(exitCode), 0);

    const { publishConfig, ...manifest } = yield* files
      .readFileString(path.join(root, "packages", name, "package.json"))
      .pipe(Effect.flatMap(Schema.decodeEffect(Manifest)));

    const published = yield* Schema.encodeEffect(Json)({
      ...manifest,
      ...publishConfig,
    });

    yield* files.writeFileString(
      path.join(folder, name, "package.json"),
      published
    );
  }
});
