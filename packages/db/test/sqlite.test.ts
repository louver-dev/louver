import { assert, describe, it } from "@effect/vitest";

import * as postgresAudit from "~/schema/postgres/audit.ts";
import * as postgresFlags from "~/schema/postgres/flags.ts";
import * as postgresProjects from "~/schema/postgres/projects.ts";
import * as sqliteAudit from "~/schema/sqlite/audit.ts";
import * as sqliteFlags from "~/schema/sqlite/flags.ts";
import * as sqliteProjects from "~/schema/sqlite/projects.ts";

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
