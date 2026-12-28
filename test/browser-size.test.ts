import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import { build } from "vite-plus";

const kilobytesOf = Effect.fnUntraced(function* (name: string) {
  const root = `${import.meta.dirname}/../packages/${name}`;

  const built = yield* Effect.promise(() =>
    build({
      build: {
        lib: { entry: "src/index.ts", formats: ["es"] },
        minify: true,
        rolldownOptions: { external: /^react/u },
        write: false,
      },
      configFile: false,
      logLevel: "error",
      oxc: { jsx: { development: false } },
      root,
    })
  );

  const files = Arr.flatMap(Arr.ensure(built), (result) =>
    "output" in result ? result.output : []
  );

  const code = Arr.map(files, (file) =>
    file.type === "chunk" ? file.code : ""
  );

  const compressed = new Blob(code)
    .stream()
    .pipeThrough(new CompressionStream("gzip"));

  const { byteLength } = yield* Effect.promise(() =>
    new Response(compressed).arrayBuffer()
  );

  return byteLength / 1000;
});

it.effect.each([
  { limit: 2.5, name: "client" },
  { limit: 2.9, name: "react" },
])("a page loads little code for @louver/$name", ({ limit, name }) =>
  Effect.gen(function* () {
    const size = yield* kilobytesOf(name);

    assert.isAbove(size, 1);

    assert.isBelow(size, limit);
  })
);
