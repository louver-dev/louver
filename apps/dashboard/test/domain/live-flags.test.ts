import { describe, expect, it } from "@effect/vitest";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import { NameSchema } from "@louver/contracts/text";

import { applyLiveEvent } from "../../src/domain/live-flags.ts";
import { flagOf } from "../setup/overview.ts";

const { Changed, Snapshot } = LiveFlagsSchema.cases;

const first = flagOf(1);
const second = flagOf(2);
const renamed = flagOf(1, { name: NameSchema.make("New name") });

describe("a live event", () => {
  it("replaces changed flags, adds new ones and removes deleted ones", () => {
    const event = Changed.make({
      deleted: [second.id],
      flags: [renamed, flagOf(3)],
    });

    expect(applyLiveEvent([first, second], event)).toStrictEqual([
      renamed,
      flagOf(3),
    ]);
  });

  it("changes nothing if it is only a sign of life", () => {
    const known = [first];

    expect(
      applyLiveEvent(known, Changed.make({ deleted: [], flags: [] }))
    ).toBe(known);
  });

  it("forgets everything before a snapshot, but keeps equal flags the same objects", () => {
    const flags = applyLiveEvent(
      [first, second],
      Snapshot.make({ flags: [renamed, flagOf(2)] })
    );

    expect(flags).toStrictEqual([renamed, second]);

    expect(flags[1]).toBe(second);
  });
});
