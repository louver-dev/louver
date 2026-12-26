import { describe, expect, it } from "@effect/vitest";
import {
  LiveFlagsSchema,
  LivePartsSchema,
  applyLiveEvent,
} from "@louver/contracts/flag/live";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";

const { Changed, Snapshot } = LiveFlagsSchema.cases;

const flagOf = (number: number, name = `Flag ${number}`) =>
  FlagOverviewSchema.make({
    clientSide: false,
    createdAt: DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00Z")),
    defaultVariants: { off: "off", on: "on" },
    description: DescriptionSchema.make(""),
    environments: [],
    id: FlagIdSchema.make(`019c0000-0000-7000-8000-00000000000${number}`),
    key: EntityKeySchema.make(`flag-${number}`),
    maintainerId: null,
    name: NameSchema.make(name),
    projectId: ProjectIdSchema.make("019c0000-0000-7000-8000-000000000000"),
    revision: 1,
    tags: [],
    variants: [
      { id: "on", value: true },
      { id: "off", value: false },
    ],
  });

const first = flagOf(1);
const second = flagOf(2);
const renamed = flagOf(1, "New name");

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
      Snapshot.make({ flags: [renamed, flagOf(2)], version: "2" })
    );

    expect(flags).toStrictEqual([renamed, second]);

    expect(flags[1]).toBe(second);
  });
});

describe("the parts to watch", () => {
  const flags = { part: "flags" } as const;
  const segments = { part: "segments" } as const;

  it.each([
    { isValid: true, parts: [flags, segments] },
    { isValid: false, parts: [flags, segments, flags] },
    { isValid: false, parts: [flags, { ...flags, version: "1" }] },
  ])("have each part at most once: $parts", ({ isValid, parts }) => {
    expect(Schema.is(LivePartsSchema)(parts)).toBe(isValid);
  });
});
