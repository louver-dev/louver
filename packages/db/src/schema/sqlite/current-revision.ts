import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { foreignKey, index, primaryKey } from "drizzle-orm/sqlite-core";

export const currentRevision = (
  table: string,
  columns: readonly [
    id: SQLiteColumn,
    environmentId: SQLiteColumn,
    revision: SQLiteColumn,
  ],
  revisions: typeof columns
) => {
  const [id, environmentId] = columns;

  return [
    primaryKey({ columns: [id, environmentId] }),
    foreignKey({
      name: `${table}_revision_fk`,
      columns: [...columns],
      foreignColumns: [...revisions],
    }).onDelete("cascade"),
    index(`${table}_environment_idx`).on(environmentId),
  ];
};
