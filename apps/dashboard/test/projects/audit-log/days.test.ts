import { describe, expect, it } from "@effect/vitest";

import { daysIn } from "#test/projects/audit-log-logic.ts";

describe("the days of the log", () => {
  it("are those of the visitor, also after a day of 23 hours", () => {
    expect(
      daysIn("America/New_York", {
        now: "2026-03-09T04:30:00Z",
        times: [
          "2026-03-09T04:10:00Z",
          "2026-03-09T03:30:00Z",
          "2026-03-08T12:00:00Z",
          "2026-03-08T04:30:00Z",
        ],
      })
    ).toStrictEqual([
      ["Today, Monday, March 9, 2026", 1],
      ["Yesterday, Sunday, March 8, 2026", 2],
      ["Saturday, March 7, 2026", 1],
    ]);
  });
});
