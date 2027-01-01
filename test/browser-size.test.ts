import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Str from "effect/String";
import { build } from "vite-plus";

import { packPackages } from "#test/setup/packed-packages.ts";

const fileNames = /^\/\/ .*$/gmu;

const kilobytesOf = Effect.fnUntraced(function* (code: string) {
  const path = yield* Path.Path;
  const files = yield* FileSystem.FileSystem;
  const packed = yield* files.makeTempDirectoryScoped();

  yield* packPackages(packed, ["js", "react"], ["--no-dts"]);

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
            replacement: path.join(packed, "$1/dist/index.js"),
          },
          {
            find: "@louver/js/store",
            replacement: path.join(packed, "js/dist/public-store.js"),
          },
        ],
      },
    })
  );

  const output = Arr.flatMap(Arr.ensure(built), (result) =>
    "output" in result ? result.output : []
  );

  const compressed = new Blob(
    Arr.map(output, (file) =>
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
