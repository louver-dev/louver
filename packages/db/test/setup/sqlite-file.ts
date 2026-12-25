import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import * as Effect from "effect/Effect";

/** Runs a statement in the SQLite database of a file. */
export const executeInFile = (filename: string, statement: string) =>
  SqliteClient.SqliteClient.pipe(
    Effect.flatMap((sql) => sql.unsafe(statement)),
    Effect.provide(SqliteClient.layer({ filename }), { local: true })
  );
