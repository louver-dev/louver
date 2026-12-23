import { assert, describe, it } from "@effect/vitest";

import * as postgresAudit from "#db/schema/postgres/audit.ts";
import * as postgresFlags from "#db/schema/postgres/flags.ts";
import * as postgresProjects from "#db/schema/postgres/projects.ts";
import * as sqliteAudit from "#db/schema/sqlite/audit.ts";
import * as sqliteFlags from "#db/schema/sqlite/flags.ts";
import * as sqliteProjects from "#db/schema/sqlite/projects.ts";

import {
  describePostgresTables,
  describeSqliteTables,
} from "./setup/tables.ts";

const postgres = { ...postgresAudit, ...postgresFlags, ...postgresProjects };
const sqlite = { ...sqliteAudit, ...sqliteFlags, ...sqliteProjects };

describe("schema", () => {
  it("has the same keys and indexes in both databases", () => {
    const tables = describeSqliteTables(sqlite);

    assert.lengthOf(tables, 8);
    assert.deepStrictEqual(describePostgresTables(postgres), tables);
  });
});
