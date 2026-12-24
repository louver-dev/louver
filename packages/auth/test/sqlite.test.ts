import { assert, describe, it } from "@effect/vitest";
import {
  describePostgresTables,
  describeSqliteTables,
} from "@louver/db/test-tables";

import { postgres } from "../src/postgres.ts";
import { sqlite } from "../src/sqlite.ts";

describe("SQLite tables", () => {
  it("have the same keys and indexes as those of Postgres", () => {
    const tables = describeSqliteTables(sqlite.tables);

    assert.lengthOf(tables, 13);

    assert.deepStrictEqual(describePostgresTables(postgres.tables), tables);
  });
});
