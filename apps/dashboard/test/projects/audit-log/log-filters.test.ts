import { describe, expect, it } from "@effect/vitest";

import { filtersFor } from "#test/projects/audit-log-logic.ts";
import { lena } from "#test/setup/kiosk.ts";

const limit = 30;

describe("a full filter", () => {
  it("never asks the server for more values than it takes", () => {
    const { isFull, pick, search } = filtersFor(limit + 1);

    expect(isFull).toBe(true);

    expect(search.person).toHaveLength(limit);

    expect(pick("person", lena.id)).toStrictEqual(search);

    expect(pick("person", "person-3").person).toHaveLength(limit - 1);
  });
});
