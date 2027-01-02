import { Database } from "@louver/db/database";
import { eq, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

const name = (text: string) => sql<string>`${sql.identifier(text)}.name`;

/** The columns that have a text in one of their rows, of all tables in the database, such as `louver_flags.name`. */
export const columnsWith = Effect.fnUntraced(function* (text: string) {
  const db = yield* Database;

  const columns = yield* db
    .select({ column: name("columns"), table: name("tables") })
    .from(
      sql`sqlite_schema as tables, pragma_table_info(tables.name) as columns`
    )
    .where(eq(sql`tables.type`, "table"));

  const found = yield* Effect.forEach(
    columns,
    ({ column, table }) =>
      Effect.map(
        db.$count(
          sql`${sql.identifier(table)}`,
          sql`instr(cast(${sql.identifier(column)} as text), ${text}) > 0`
        ),
        (rows) => (rows > 0 ? [`${table}.${column}`] : [])
      ),
    { concurrency: 1 }
  );

  return Arr.flatten(found);
});
