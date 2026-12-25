import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Arr from "effect/Array";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Order from "effect/Order";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Record from "effect/Record";
import * as Runtime from "effect/Runtime";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const schemas = Arr.flatMap(["packages/db", "packages/auth"], (root) => [
  { dialect: "sqlite", folder: "sqlite", root },
  { dialect: "postgresql", folder: "postgres", root },
]);

type SchemaPlace = (typeof schemas)[number];

class MigrationsOutdated extends Schema.TaggedError<
  MigrationsOutdated,
  { readonly brand: unique symbol }
>()("MigrationsOutdated", { problems: Schema.Array(Schema.String) }) {
  override readonly [Runtime.errorReported] = false;
}

const encodeRecord = Schema.encodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String))
);

const migrationsFolder = ({ folder, root }: SchemaPlace) =>
  `${root}/migrations/${folder}`;

const recordFile = ({ folder, root }: SchemaPlace) =>
  `${root}/src/migrations/${folder}.gen.ts`;

const generateArgs = (place: SchemaPlace) => [
  "generate",
  `--dialect=${place.dialect}`,
  `--schema=${place.root}/src/schema/${place.folder}`,
  `--out=${migrationsFolder(place)}`,
];

const drizzleKit = "packages/db/node_modules/.bin/drizzle-kit";

const renderRecord = Effect.fnUntraced(function* (place: SchemaPlace) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = yield* fs.glob(`${migrationsFolder(place)}/*/migration.sql`);

  const entries = yield* Effect.forEach(
    Arr.sort(files, Order.String),
    (file) =>
      Effect.map(
        fs.readFileString(file),
        (sql) => [path.basename(path.dirname(file)), sql] as const
      ),
    { concurrency: "unbounded" }
  );

  const record = yield* encodeRecord(Record.fromEntries(entries));

  return `export const migrations = ${record};\n`;
});

const run = Effect.fnUntraced(function* (
  command: string,
  args: readonly string[]
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  yield* spawner
    .exitCode(
      ChildProcess.make(command, args, {
        stderr: "inherit",
        stdin: "inherit",
        stdout: "inherit",
      })
    )
    .pipe(
      Effect.filterOrFail(
        (exitCode) => exitCode === 0,
        () => new MigrationsOutdated({ problems: [`${command} failed`] })
      )
    );
});

const write = Effect.fnUntraced(function* (place: SchemaPlace) {
  const fs = yield* FileSystem.FileSystem;

  yield* run(drizzleKit, generateArgs(place));

  yield* run("node_modules/.bin/vp", ["fmt", migrationsFolder(place)]);

  const record = yield* renderRecord(place);

  yield* fs.writeFileString(recordFile(place), record);
});

const findProblems = Effect.fnUntraced(function* (place: SchemaPlace) {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const output = yield* spawner.string(
    ChildProcess.make(drizzleKit, [
      ...generateArgs(place),
      "--explain",
      "--output=json",
    ])
  );

  const record = yield* fs.readFileString(recordFile(place));

  return [
    ...(Str.includes(output, '"status":"no_changes"')
      ? []
      : [`${migrationsFolder(place)} does not match its schema: ${output}`]),
    ...(record === (yield* renderRecord(place))
      ? []
      : [`${recordFile(place)} does not match ${migrationsFolder(place)}`]),
  ];
});

const findChangesOfPublished = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(
      "git",
      [
        "diff",
        "--exit-code",
        "--stat",
        "--diff-filter=a",
        "--merge-base",
        "origin/main",
        "--",
        ...Arr.map(schemas, (place) => migrationsFolder(place)),
      ],
      { stderr: "inherit", stdout: "inherit" }
    )
  );

  return exitCode === 0
    ? []
    : [
        "Databases may have run the migrations of origin/main. Put them back as they were there, and add a new migration.",
      ];
});

const check = Effect.gen(function* () {
  const problems = (yield* Effect.all(
    [
      findChangesOfPublished,
      ...Arr.map(schemas, (place) => findProblems(place)),
    ],
    { concurrency: "unbounded" }
  )).flat();

  yield* Effect.forEach(problems, (problem) => Console.error(problem), {
    concurrency: 1,
    discard: true,
  });

  return yield* problems.length === 0
    ? Effect.void
    : new MigrationsOutdated({ problems });
});

const migrations = Command.make(
  "migrations",
  {
    write: Flag.Boolean("write").pipe(
      Flag.withDescription("Generate the missing migrations"),
      Flag.withDefault(false)
    ),
  },
  ({ write: shouldWrite }) =>
    shouldWrite
      ? Effect.forEach(schemas, write, { concurrency: 1, discard: true })
      : check
);

NodeRuntime.runMain(
  migrations.pipe(
    Command.run({ version: "0.0.0" }),
    Effect.provide(NodeServices.layer)
  )
);
