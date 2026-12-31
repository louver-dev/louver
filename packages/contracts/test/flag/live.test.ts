import { assert, describe, expect, it } from "@effect/vitest";
import { LiveFlagsSchema, keepEqual } from "@louver/contracts/flag/live";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { send } from "#test/setup/send.ts";

const segmentOf = (id: string, name: string) => ({ id, name });

describe(keepEqual, () => {
  it("keeps equal ones the same objects, and takes the others", () => {
    const testers = segmentOf("1", "Testers");
    const renamed = segmentOf("2", "Press");

    const kept = keepEqual(
      [testers, segmentOf("2", "Partners"), segmentOf("3", "Staff")],
      [renamed, segmentOf("1", "Testers")]
    );

    expect(kept).toStrictEqual([renamed, testers]);

    expect(kept[1]).toBe(testers);
  });
});

describe("a live event", () => {
  it.effect.prop(
    "arrives as it was sent",
    { event: LiveFlagsSchema },
    ({ event }) =>
      Effect.gen(function* () {
        const arrived = yield* send(LiveFlagsSchema, event);

        assert.isTrue(Equal.equals(arrived, event));
      })
  );
});
