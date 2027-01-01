import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Record from "effect/Record";
import * as Str from "effect/String";
import { build } from "vite-plus";

import { repositoryRoot, writeProject } from "#test/setup/fixture-project.ts";
import { packPackages } from "#test/setup/packed-packages.ts";

class Installed extends Context.Service<Installed, string>()(
  "louver-monorepo/test/effect-modules.test/Installed"
) {
  static readonly layer = Layer.effect(
    Installed,
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* repositoryRoot;
      const project = yield* writeProject({});
      const modules = path.join(project, "node_modules");

      yield* packPackages(
        path.join(modules, "@louver"),
        ["effect"],
        ["--no-dts"]
      );

      yield* files.symlink(
        path.join(root, "node_modules/effect"),
        path.join(modules, "effect")
      );

      return project;
    })
  );
}

const write = Effect.fnUntraced(function* (code: string) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const project = yield* Installed;
  const file = path.join(project, "app.mjs");

  yield* files.writeFileString(file, code);

  return file;
});

const modulesIn = Effect.fnUntraced(function* (code: string) {
  const entry = yield* write(code);

  const built = yield* Effect.promise(() =>
    build({
      build: {
        lib: { entry, formats: ["es"] },
        rolldownOptions: { external: /^effect/u },
        write: false,
      },
      configFile: false,
      logLevel: "error",
    })
  );

  return Arr.flatMap(Arr.ensure(built), (result) =>
    "output" in result
      ? Arr.flatMap(result.output, (file) =>
          file.type === "chunk" ? Record.keys(file.modules) : []
        )
      : []
  );
});

layer(Installed.layer.pipe(Layer.provideMerge(NodeServices.layer)))(
  "The modules of @louver/effect",
  (it) => {
    it.effect.each([
      {
        code: 'import { Flag } from "@louver/effect";',
        name: "@louver/effect",
      },
      {
        code: 'import * as Flag from "@louver/effect/Flag";',
        name: "@louver/effect/Flag",
      },
    ])("bring no service for an app that takes Flag from $name", ({ code }) =>
      Effect.gen(function* () {
        const modules = yield* modulesIn(
          `${code}\nexport const isNew = Flag.boolean("new");`
        );

        assert.isTrue(Arr.some(modules, Str.endsWith("/simple-flags.js")));

        assert.isFalse(Arr.some(modules, Str.includes("/service")));
      })
    );

    it.effect("are the same from the main entry and from their own", () =>
      Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

        const file = yield* write(`
import { Flag, Louver, LouverError } from "@louver/effect";
import * as OwnFlag from "@louver/effect/Flag";
import * as OwnLouver from "@louver/effect/Louver";
import * as OwnError from "@louver/effect/LouverError";

const same = (one, other) => Object.keys(one).filter((name) => one[name] === other[name]);

console.log(...same(Flag, OwnFlag), ...same(Louver, OwnLouver), ...same(LouverError, OwnError));`);

        const names = yield* spawner.string(ChildProcess.make("node", [file]), {
          includeStderr: true,
        });

        assert.strictEqual(
          Str.trim(names),
          "boolean make number oneOf string Service DamagedFlags DatabaseFailed Forbidden InvalidChange NeverSaved RulesWouldBeLost"
        );
      })
    );
  }
);
