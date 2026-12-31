import { describe, expect, it } from "@effect/vitest";
import { mostRows } from "@louver/contracts/flag/list/answer";
import { UsesCallSchema } from "@louver/contracts/flag/list/segment-uses";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { kioskIds } from "@louver/contracts/test-overview";
import * as Schema from "effect/Schema";

const isCall = Schema.is(UsesCallSchema);

const everywhere = {
  onlyOn: false,
  projectId: kioskIds.project,
  segmentId: SegmentIdSchema.make("019c0000-0000-7000-8000-000000000301"),
};

const here = { ...everywhere, environmentId: kioskIds.environment };

describe("a question about the uses of a segment", () => {
  it("can ask for a whole list in one environment, but not in all of them", () => {
    expect([
      isCall({ ...here, rows: mostRows }),
      isCall({ ...everywhere, rows: 100 }),
      isCall({ ...everywhere, rows: 101 }),
    ]).toStrictEqual([true, true, false]);
  });
});
