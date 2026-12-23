import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Runtime from "effect/Runtime";
import * as Schema from "effect/Schema";

const Dependencies = Schema.optional(
  Schema.Record(Schema.String, Schema.String)
);

const decodeManifest = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      dependencies: Dependencies,
      devDependencies: Dependencies,
      optionalDependencies: Dependencies,
    })
  )
);

const decodeTsconfig = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Struct({ extends: Schema.String }))
);

class WorkspacesDiffer extends Schema.TaggedError<
  WorkspacesDiffer,
  { readonly brand: unique symbol }
>()("WorkspacesDiffer", { count: Schema.Int }) {
  override readonly [Runtime.errorReported] = false;
}

const usesIn = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const manifest = yield* decodeManifest(yield* fs.readFileString(file));

  return [
    manifest.dependencies,
    manifest.devDependencies,
    manifest.optionalDependencies,
  ].flatMap((dependencies) =>
    Object.entries(dependencies ?? {}).flatMap(([name, specifier]) =>
      specifier.startsWith("workspace:") ? [] : [{ file, name, specifier }]
    )
  );
});

const extendsBase = Effect.fnUntraced(function* (workspace: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const tsconfig = yield* fs
    .readFileString(path.join(workspace, "tsconfig.json"))
    .pipe(Effect.flatMap(decodeTsconfig));

  return path.join(workspace, tsconfig.extends) === "tsconfig.base.json";
});

const specifierProblems = (uses: Effect.Success<ReturnType<typeof usesIn>>) => {
  const isShared = new Set(uses.map(({ file }) => file)).size > 1;

  const allowed = isShared
    ? /^catalog:/u
    : /^(?:catalog:.*|(?:npm:.+@)?\d+\.\d+\.\d+(?:-[\w.-]+)?)$/u;

  const advice = isShared
    ? 'several packages use it, so put it into the catalog of pnpm-workspace.yaml and write "catalog:"'
    : "write an exact version";

  return uses
    .filter(({ specifier }) => !allowed.test(specifier))
    .map(
      ({ file, name, specifier }) =>
        `${file}: ${name} is "${specifier}", ${advice}.`
    );
};

const checkWorkspaces = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const manifests = yield* fs.glob([
    "**/package.json",
    "!**/node_modules/**",
    "!.{agents,claude,codex}/**",
  ]);

  const uses = yield* Effect.forEach(manifests, usesIn, {
    concurrency: "unbounded",
  });

  const withoutBase = yield* Effect.filter(
    manifests.map((file) => path.dirname(file)).filter((dir) => dir !== "."),
    (workspace) =>
      extendsBase(workspace).pipe(
        Effect.map((isExtended) => !isExtended),
        Effect.orElseSucceed(() => true)
      ),
    { concurrency: "unbounded" }
  );

  const problems = [
    ...Map.groupBy(uses.flat(), ({ name }) => name)
      .values()
      .flatMap((group) => specifierProblems(group)),
    ...withoutBase.map(
      (workspace) =>
        `${workspace} needs a tsconfig.json that extends tsconfig.base.json.`
    ),
  ];

  yield* Effect.forEach(problems, (problem) => Console.error(problem), {
    concurrency: 1,
    discard: true,
  });

  return yield* problems.length === 0
    ? Effect.void
    : new WorkspacesDiffer({ count: problems.length });
});

NodeRuntime.runMain(checkWorkspaces.pipe(Effect.provide(NodeServices.layer)));
