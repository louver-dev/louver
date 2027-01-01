import { assert } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Record from "effect/Record";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { Databases } from "./databases.ts";

const root = `${import.meta.dirname}/../../../..`;

const manifests = {
  "@effect/platform-node": import.meta
    .resolve("@effect/platform-node/package.json"),
  "@effect/sql-pg": import.meta.resolve("@effect/sql-pg/package.json"),
  "@effect/sql-sqlite-node": import.meta
    .resolve("@effect/sql-sqlite-node/package.json"),
  "@types/node": import.meta.resolve("@types/node/package.json"),
  "@types/pg": import.meta.resolve("@types/pg/package.json"),
  effect: import.meta.resolve("effect/package.json"),
  mongodb: import.meta.resolve("mongodb/package.json"),
  pg: import.meta.resolve("pg/package.json"),
};

const settings = `{
  "compilerOptions": {
    "allowImportingTsExtensions": true,
    "module": "nodenext",
    "noEmit": true,
    "skipLibCheck": true,
    "strict": true,
    "types": ["node"]
  }
}`;

const helpers = {
  effect: {
    "editor.ts": `
import * as Flag from "@louver/effect/Flag";
import type * as Louver from "@louver/effect/Louver";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ClientLive } from "./client.ts";
import { database } from "./database.ts";
import { Flags } from "./flags.ts";

const editor = Effect.map(Flags.Changes, ({ as }) =>
  as({ id: "17", role: "editor" })
);

const live = Flags.live.pipe(Layer.provide(ClientLive));

export const turnOn = (names: readonly string[]) =>
  editor.pipe(
    Effect.flatMap((flags) =>
      Effect.forEach(names, (name) => flags.turnOn(Flag.boolean(name)), {
        concurrency: "unbounded",
      })
    ),
    Effect.provide(live),
    Effect.runPromise
  );

export const read = () =>
  editor.pipe(
    Effect.flatMap((flags) => flags.read),
    Effect.provide(live),
    Effect.runPromise
  );

export const saveTwice = (next: Louver.SavedFlags) =>
  Effect.all([database.save(next), database.save(next)], {
    concurrency: "unbounded",
  }).pipe(Effect.provide(ClientLive), Effect.runPromise);
`,
    "start.ts": 'import "./main.ts";',
  },
  js: {
    "editor.ts": `
import { Flag } from "@louver/js";
import type { SavedFlags } from "@louver/js";

import { database } from "./database.ts";
import { louver } from "./flags.ts";

const editor = louver.as({ id: "17", role: "editor" });

export const turnOn = (names: readonly string[]) =>
  Promise.all(names.map((name) => editor.turnOn(Flag.boolean(name))));

export const read = () => editor.read();

export const saveTwice = (next: SavedFlags) => {
  const change = { at: new Date(), by: "17", changed: [] };

  return Promise.all([database.save(next, change), database.save(next, change)]);
};
`,
    "lose-connection.ts": `
import { Client } from "pg";

import { database } from "./database.ts";

const told = new Promise((resolve) => {
  console.error = resolve;
});

await database.load();

const other = new Client({ connectionString: process.env["DATABASE_URL"] });

await other.connect();

await other.query(
  "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()"
);

console.log(await told);

await database.load();

process.exit();
`,
    "start.ts": 'import "./main.ts";\n\nprocess.exit();',
  },
};

const scripts = {
  "change.ts": `
import { turnOn } from "./editor.ts";

await turnOn(process.argv.slice(2));

process.exit();
`,
  "read.ts": `
import { read } from "./editor.ts";

const { flags, version } = await read();

const on = Object.entries(flags).filter(([, flag]) => flag.on);

console.log([version, ...on.map(([key]) => key)].join("\\n"));

process.exit();
`,
  "save-twice.ts": `
import { saveTwice } from "./editor.ts";

const stored = await saveTwice({
  flags: {},
  format: 1,
  sdkKeys: {},
  segments: {},
  version: Number(process.argv[2]),
});

console.log(stored.toSorted().join());

process.exit();
`,
};

const codeBlock =
  /^```(?<language>\w+)\n(?:\/\/ (?<file>\S+)\n)?(?<code>.*?)^```/gmsu;

const quickStarts = {
  effect: "Quick start",
  js: "Keep the flags in your database",
};

const codeUnder = Effect.fnUntraced(function* (
  name: keyof typeof helpers,
  heading: string
) {
  const files = yield* FileSystem.FileSystem;

  const readme = yield* files.readFileString(
    `${root}/packages/${name}/README.md`
  );

  const section = yield* Arr.findFirst(
    Str.split(readme, /^#+ /mu),
    Str.startsWith(`${heading}\n`)
  ).pipe(Effect.fromOption);

  return Record.fromEntries(
    Arr.map([...Str.matchAll(codeBlock)(section)], ({ groups = {} }) => [
      groups["file"] ?? groups["language"] ?? "",
      groups["code"] ?? "",
    ])
  );
});

/**
 * An app with the code from the README of a package, in a folder of its own. It starts with the code of the quick start, which uses SQLite. The code under the heading `database` replaces files of it. TypeScript has checked it.
 *
 * Each call starts a new process, like another server, and dies with its output if it fails.
 */
export const createReadmeApp = Effect.fnUntraced(function* ({
  database,
  name,
}: {
  readonly database: "MongoDB" | "PostgreSQL" | "SQLite";
  readonly name: keyof typeof helpers;
}) {
  const databases = yield* Databases;
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const folder = yield* files.makeTempDirectoryScoped();

  const packages = {
    ...Record.map(manifests, (manifest) =>
      path.dirname(new URL(manifest).pathname)
    ),
    "@louver/effect": path.join(root, "packages/effect"),
    "@louver/js": path.join(root, "packages/js"),
  };

  for (const [installed, target] of Record.toEntries(packages)) {
    const link = path.join(folder, "node_modules", installed);

    yield* files.makeDirectory(path.dirname(link), { recursive: true });

    yield* files.symlink(target, link);
  }

  const quickStart = yield* codeUnder(name, quickStarts[name]);

  const { sql = "", ...example } =
    database === "SQLite" ? quickStart : yield* codeUnder(name, database);

  assert.isNotEmpty(example);

  assert.containsAllKeys(quickStart, Record.keys(example));

  const address = {
    MongoDB: databases.mongo,
    PostgreSQL: databases.postgres(sql),
    SQLite: Effect.succeed(""),
  };

  const url = yield* address[database];

  const all: Record.ReadonlyRecord<string, string> = {
    ...quickStart,
    ...example,
    ...helpers[name],
    ...scripts,
    "package.json": '{ "type": "module" }',
    "tsconfig.json": settings,
  };

  for (const [file, content] of Record.toEntries(all)) {
    yield* files.writeFileString(path.join(folder, file), content);
  }

  const run = Effect.fnUntraced(function* (
    command: string,
    args: readonly string[]
  ) {
    const { all: output, exitCode } = yield* spawner.spawn(
      ChildProcess.make(command, args, {
        cwd: folder,
        env: { DATABASE_URL: url, NODE_NO_WARNINGS: "1" },
        extendEnv: true,
      })
    );

    const printed = yield* output.pipe(Stream.decodeText, Stream.mkString);

    const code = yield* exitCode;

    assert.strictEqual(Number(code), 0, printed);

    return Str.trim(printed);
  }, Effect.scoped);

  yield* run(path.join(root, "node_modules/.bin/effect-tsgo"), ["tsc"]);

  return {
    loseConnection: run("node", ["lose-connection.ts"]),
    saveTwice: (version: number) =>
      run("node", ["save-twice.ts", `${version}`]),
    saved: Effect.map(run("node", ["read.ts"]), Str.split("\n")),
    start: run("node", ["start.ts"]),
    turnOn: (names: readonly string[]) => run("node", ["change.ts", ...names]),
  };
});
