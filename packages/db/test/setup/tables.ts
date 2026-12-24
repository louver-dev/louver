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
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";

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
  Arr.map(columns, (column) => ("name" in column ? column.name : "expression"));

const describeTable = (table: TableConfig) => ({
  columns: Arr.map(table.columns, ({ isUnique, name, notNull, primary }) => ({
    isUnique,
    name,
    notNull,
    primary,
  })),
  foreignKeys: Arr.map(table.foreignKeys, ({ onDelete, reference }) => {
    const { columns, foreignColumns, foreignTable } = reference();

    return {
      columns: namesOf(columns),
      foreignColumns: namesOf(foreignColumns),
      foreignTable: getTableName(foreignTable),
      onDelete,
    };
  }),
  indexes: Arr.map(table.indexes, ({ config }) => ({
    columns: namesOf(config.columns),
    name: config.name,
    unique: config.unique ?? false,
  })),
  name: table.name,
  primaryKeys: Arr.map(table.primaryKeys, ({ columns }) => namesOf(columns)),
  uniqueConstraints: Arr.map(table.uniqueConstraints, ({ columns }) =>
    namesOf(columns)
  ),
});

const describeTables = <Entry, SchemaTable extends Entry>(
  schema: Readonly<Record<string, Entry>>,
  isTable: (entry: Entry) => entry is SchemaTable,
  read: (table: SchemaTable) => TableConfig
) =>
  Fn.pipe(
    schema,
    Record.values,
    Arr.filter((entry) => isTable(entry)),
    Arr.map((table) => describeTable(read(table)))
  );

/** Describes the columns, keys, and indexes of all tables in a Postgres schema. */
export const describePostgresTables = (
  schema: Readonly<Record<string, PgTable | (() => ColumnBuilderBase)>>
) => describeTables(schema, (entry) => is(entry, PgTable), readPostgresTable);

/** Describes the columns, keys, and indexes of all tables in a SQLite schema. */
export const describeSqliteTables = (
  schema: Readonly<Record<string, SQLiteTable | (() => ColumnBuilderBase)>>
) => describeTables(schema, (entry) => is(entry, SQLiteTable), readSqliteTable);
