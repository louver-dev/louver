import { assert, describe, it } from "@effect/vitest";

import * as postgresAudit from "#db/schema/postgres/audit.ts";
import * as postgresFlags from "#db/schema/postgres/flags.ts";
import * as postgresProjects from "#db/schema/postgres/projects.ts";
import * as postgresSegments from "#db/schema/postgres/segments.ts";
import * as sqliteAudit from "#db/schema/sqlite/audit.ts";
import * as sqliteFlags from "#db/schema/sqlite/flags.ts";
import * as sqliteProjects from "#db/schema/sqlite/projects.ts";
import * as sqliteSegments from "#db/schema/sqlite/segments.ts";
import {
  describePostgresTables,
  describeSqliteTables,
} from "#test/setup/tables.ts";

const postgres = {
  ...postgresAudit,
  ...postgresFlags,
  ...postgresProjects,
  ...postgresSegments,
};

const sqlite = {
  ...sqliteAudit,
  ...sqliteFlags,
  ...sqliteProjects,
  ...sqliteSegments,
};

describe("SQLite tables", () => {
  it("have the same keys and indexes as those of Postgres", () => {
    const tables = describeSqliteTables(sqlite);

    assert.lengthOf(tables, 11);

    assert.deepStrictEqual(describePostgresTables(postgres), tables);
  });
});
