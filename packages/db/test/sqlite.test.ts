import { assert, describe, it } from "@effect/vitest";

import * as postgresAudit from "../src/schema/postgres/audit.ts";
import * as postgresFlags from "../src/schema/postgres/flags.ts";
import * as postgresProjects from "../src/schema/postgres/projects.ts";
import * as sqliteAudit from "../src/schema/sqlite/audit.ts";
import * as sqliteFlags from "../src/schema/sqlite/flags.ts";
import * as sqliteProjects from "../src/schema/sqlite/projects.ts";
import {
  describePostgresTables,
  describeSqliteTables,
} from "./setup/tables.ts";

const postgres = { ...postgresAudit, ...postgresFlags, ...postgresProjects };
const sqlite = { ...sqliteAudit, ...sqliteFlags, ...sqliteProjects };

describe("SQLite tables", () => {
  it("have the same keys and indexes as those of Postgres", () => {
    const tables = describeSqliteTables(sqlite);

    assert.lengthOf(tables, 8);

    assert.deepStrictEqual(describePostgresTables(postgres), tables);
  });
});
