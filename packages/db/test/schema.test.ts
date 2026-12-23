import { assert, describe, it } from "@effect/vitest";
import type { Column, Table } from "drizzle-orm";
import { getTableName } from "drizzle-orm";
import { getTableConfig as readPostgresTable } from "drizzle-orm/pg-core";
import { getTableConfig as readSqliteTable } from "drizzle-orm/sqlite-core";

import * as postgresAudit from "#db/schema/postgres/audit.ts";
import * as postgresFlags from "#db/schema/postgres/flags.ts";
import * as postgresProjects from "#db/schema/postgres/projects.ts";
import * as sqliteAudit from "#db/schema/sqlite/audit.ts";
import * as sqliteFlags from "#db/schema/sqlite/flags.ts";
import * as sqliteProjects from "#db/schema/sqlite/projects.ts";

const postgres = { ...postgresAudit, ...postgresFlags, ...postgresProjects };
const sqlite = { ...sqliteAudit, ...sqliteFlags, ...sqliteProjects };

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
  })),
  name: table.name,
  primaryKeys: table.primaryKeys.map(({ columns }) => namesOf(columns)),
  uniqueConstraints: table.uniqueConstraints.map(({ columns }) =>
    namesOf(columns)
  ),
});

describe("schema", () => {
  it.each([
    [sqlite.auditEvents, postgres.auditEvents],
    [sqlite.environments, postgres.environments],
    [sqlite.flagConfigs, postgres.flagConfigs],
    [sqlite.flagRevisions, postgres.flagRevisions],
    [sqlite.flags, postgres.flags],
    [sqlite.projects, postgres.projects],
    [sqlite.sdkKeys, postgres.sdkKeys],
  ])("has the same keys and indexes in both databases", (left, right) => {
    assert.deepStrictEqual(
      describeTable(readPostgresTable(right)),
      describeTable(readSqliteTable(left))
    );
  });
});
