import { assert, describe, it } from "@effect/vitest";
import {
  describePostgresTables,
  describeSqliteTables,
} from "@louver/db/test-tables";

import { postgres } from "#auth/postgres.ts";
import { sqlite } from "#auth/sqlite.ts";

describe("SQLite tables", () => {
  it("have the same keys and indexes as those of Postgres", () => {
    const tables = describeSqliteTables(sqlite.tables);

    assert.lengthOf(tables, 17);

    assert.deepStrictEqual(describePostgresTables(postgres.tables), tables);
  });
});
