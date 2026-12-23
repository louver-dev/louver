import { assert, describe, it } from "@effect/vitest";
import {
  describePostgresTables,
  describeSqliteTables,
} from "@louver/db/test-tables";

import * as postgres from "#auth/schema/postgres/tables.ts";
import * as sqlite from "#auth/schema/sqlite/tables.ts";

describe("schema", () => {
  it("has the same keys and indexes in both databases", () => {
    const tables = describeSqliteTables(sqlite);

    assert.lengthOf(tables, 5);
    assert.deepStrictEqual(describePostgresTables(postgres), tables);
  });
});
