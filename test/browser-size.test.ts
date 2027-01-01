import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Str from "effect/String";
import { build } from "vite-plus";

import { repositoryRoot } from "#test/setup/fixture-project.ts";

const fileNames = /^\/\/ .*$/gmu;

const packPackages = Effect.gen(function* () {
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const files = yield* FileSystem.FileSystem;
  const root = yield* repositoryRoot;
  const packed = yield* files.makeTempDirectoryScoped();

  for (const name of ["js", "react"]) {
    yield* spawner.string(
      ChildProcess.make(
        path.join(root, "node_modules/.bin/vp"),
        [
          "pack",
          "--filter",
          `packages/${name}`,
          "--no-dts",
          "--out-dir",
          path.join(packed, name),
        ],
        { cwd: root }
      )
    );

    yield* files.copyFile(
      path.join(root, "packages", name, "package.json"),
      path.join(packed, name, "package.json")
    );
  }

  return packed;
});

const kilobytesOf = Effect.fnUntraced(function* (code: string) {
  const path = yield* Path.Path;
  const packed = yield* packPackages;
  const page = path.join(packed, "page.js");

  const built = yield* Effect.promise(() =>
    build({
      build: {
        lib: { entry: page, formats: ["es"] },
        minify: true,
        rolldownOptions: { external: /^react/u },
        write: false,
      },
      configFile: false,
      logLevel: "error",
      plugins: [
        {
          load: (id) => (id === page ? code : undefined),
          name: "page",
          resolveId: (id) => (id === page ? page : undefined),
        },
      ],
      resolve: {
        alias: [
          {
            find: /^@louver\/(?<name>js|react)$/u,
            replacement: path.join(packed, "$1/index.js"),
          },
          {
            find: "@louver/js/store",
            replacement: path.join(packed, "js/public-store.js"),
          },
        ],
      },
    })
  );

  const files = Arr.flatMap(Arr.ensure(built), (result) =>
    "output" in result ? result.output : []
  );

  const compressed = new Blob(
    Arr.map(files, (file) =>
      file.type === "chunk" ? Str.replaceAll(file.code, fileNames, "") : ""
    )
  )
    .stream()
    .pipeThrough(new CompressionStream("gzip"));

  const { byteLength } = yield* Effect.promise(() =>
    new Response(compressed).arrayBuffer()
  );

  return byteLength / 1000;
});

layer(NodeServices.layer)("The published packages", (it) => {
  it.effect.each([
    {
      code: 'export { Flag, createClient } from "@louver/js";',
      limit: 2.5,
      name: "js",
    },
    { code: 'export * from "@louver/react";', limit: 2.9, name: "react" },
  ])("load little code into a page for @louver/$name", ({ code, limit }) =>
    Effect.gen(function* () {
      const size = yield* kilobytesOf(code);

      assert.isAbove(size, 1);

      assert.isBelow(size, limit);
    })
  );
});
