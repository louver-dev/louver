import { assert, describe, it } from "@effect/vitest";
import {
  describePostgresTables,
  describeSqliteTables,
} from "@louver/db/test-tables";

import * as postgres from "../src/schema/postgres/tables.ts";
import * as sqlite from "../src/schema/sqlite/tables.ts";

describe("SQLite tables", () => {
  it("have the same keys and indexes as those of Postgres", () => {
    const tables = describeSqliteTables(sqlite);

    assert.lengthOf(tables, 6);

    assert.deepStrictEqual(describePostgresTables(postgres), tables);
  });
});
