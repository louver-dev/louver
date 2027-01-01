import * as NodeServices from "@effect/platform-node/NodeServices";
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import type { SavedFlags } from "@louver/core/saved";
import { eq } from "drizzle-orm";
import { makeWithDefaults } from "drizzle-orm/effect-sqlite-node/driver";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

const Json = Schema.fromJsonString(Schema.Unknown);

const Rows = Schema.Array(Schema.Struct({ saved: Json }));

/** What an app writes with Effect SQL. */
export const withEffectSql = {
  load: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`select saved from flags where id = 1`;
    const [row] = yield* Schema.decodeUnknownEffect(Rows)(rows);

    return row?.saved;
  }),
  save: Effect.fnUntraced(function* (next: SavedFlags) {
    const sql = yield* SqlClient.SqlClient;
    const saved = yield* Schema.encodeEffect(Json)(next);

    const stored = yield* sql`
      insert into flags (id, version, saved) values (1, ${next.version}, ${saved})
      on conflict (id) do update set version = excluded.version, saved = excluded.saved
      where version = excluded.version - 1
      returning version`;

    return stored.length === 1;
  }),
};

const flags = sqliteTable("flags", {
  id: integer().primaryKey(),
  saved: text({ mode: "json" }).notNull(),
  version: integer().notNull(),
});

/** What an app writes with Drizzle. */
export const withDrizzle = {
  load: Effect.gen(function* () {
    const db = yield* makeWithDefaults();
    const [row] = yield* db.select().from(flags).where(eq(flags.id, 1));

    return row?.saved;
  }),
  save: Effect.fnUntraced(function* (next: SavedFlags) {
    const db = yield* makeWithDefaults();
    const row = { saved: next, version: next.version };

    const stored = yield* db
      .insert(flags)
      .values({ id: 1, ...row })
      .onConflictDoUpdate({
        set: row,
        setWhere: eq(flags.version, next.version - 1),
        target: flags.id,
      })
      .returning({ version: flags.version });

    return stored.length === 1;
  }),
};

/** Creates a SQLite file with the table. Each use of the layer is a connection of its own, like in another process. The file goes away with the scope. */
export const createFile = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped();

  const connection = SqliteClient.layer({
    filename: path.join(directory, "app.db"),
  }).pipe(Layer.fresh);

  yield* SqlClient.SqlClient.pipe(
    Effect.flatMap(
      (sql) =>
        sql`create table flags (id integer primary key, version integer not null, saved text not null)`
    ),
    Effect.provide(connection)
  );

  return connection;
}).pipe(Effect.provide(NodeServices.layer));
