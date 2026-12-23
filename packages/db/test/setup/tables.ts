import type { Column, ColumnBuilderBase, Table } from "drizzle-orm";
import { getTableName, is } from "drizzle-orm";
import {
  getTableConfig as readPostgresTable,
  PgTable,
} from "drizzle-orm/pg-core";
import {
  getTableConfig as readSqliteTable,
  SQLiteTable,
} from "drizzle-orm/sqlite-core";

interface TableConfig {
  readonly name: string;
  readonly columns: readonly Column[];
  readonly foreignKeys: readonly {
    readonly onDelete: string | undefined;
    readonly reference: () => {
      readonly columns: readonly Column[];
      readonly foreignColumns: readonly Column[];
      readonly foreignTable: Table;
    };
  }[];
  readonly indexes: readonly {
    readonly config: {
      readonly columns: readonly object[];
      readonly name?: string | undefined;
      readonly unique?: boolean | undefined;
    };
  }[];
  readonly primaryKeys: readonly { readonly columns: readonly Column[] }[];
  readonly uniqueConstraints: readonly {
    readonly columns: readonly Column[];
  }[];
}

const namesOf = (columns: readonly object[]) =>
  columns.map((column) => ("name" in column ? column.name : "expression"));

const describeTable = (table: TableConfig) => ({
  columns: table.columns.map(({ isUnique, name, notNull, primary }) => ({
    isUnique,
    name,
    notNull,
    primary,
  })),
  foreignKeys: table.foreignKeys.map(({ onDelete, reference }) => {
    const { columns, foreignColumns, foreignTable } = reference();

    return {
      columns: namesOf(columns),
      foreignColumns: namesOf(foreignColumns),
      foreignTable: getTableName(foreignTable),
      onDelete,
    };
  }),
  indexes: table.indexes.map(({ config }) => ({
    columns: namesOf(config.columns),
    name: config.name,
    unique: config.unique ?? false,
  })),
  name: table.name,
  primaryKeys: table.primaryKeys.map(({ columns }) => namesOf(columns)),
  uniqueConstraints: table.uniqueConstraints.map(({ columns }) =>
    namesOf(columns)
  ),
});

const describeTables = <Entry, SchemaTable extends Entry>(
  schema: Readonly<Record<string, Entry>>,
  isTable: (entry: Entry) => entry is SchemaTable,
  read: (table: SchemaTable) => TableConfig
) =>
  Object.values(schema)
    .filter((entry) => isTable(entry))
    .map((table) => describeTable(read(table)));

/** Describes the columns, keys, and indexes of all tables in a Postgres schema. */
export const describePostgresTables = (
  schema: Readonly<Record<string, PgTable | (() => ColumnBuilderBase)>>
) => describeTables(schema, (entry) => is(entry, PgTable), readPostgresTable);

/** Describes the columns, keys, and indexes of all tables in a SQLite schema. */
export const describeSqliteTables = (
  schema: Readonly<Record<string, SQLiteTable | (() => ColumnBuilderBase)>>
) => describeTables(schema, (entry) => is(entry, SQLiteTable), readSqliteTable);
