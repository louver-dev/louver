import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/** Runs a statement in the SQLite database of a file. */
export const executeInFile = (filename: string, statement: string) =>
  SqliteClient.SqliteClient.pipe(
    Effect.flatMap((sql) => sql.unsafe(statement)),
    Effect.provide(SqliteClient.layer({ filename }), { local: true })
  );

/** The path for a new database. The file goes away with the scope. */
export const newFile = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped();

  return path.join(directory, "louver.db");
});
