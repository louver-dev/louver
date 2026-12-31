import { assert, describe, expect, it } from "@effect/vitest";
import {
  LiveFlagsSchema,
  applySegmentsEvent,
} from "@louver/contracts/flag/live";
import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Order from "effect/Order";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { send } from "#test/setup/send.ts";

const { SegmentsChanged, SegmentsSnapshot } = LiveFlagsSchema.cases;

const segmentOf = (number: number, name = `Segment ${number}`) =>
  ListedSegmentSchema.make({
    createdAt: DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00Z")),
    description: DescriptionSchema.make(""),
    environments: [],
    id: SegmentIdSchema.make(`019c0000-0000-7000-8000-00000000000${number}`),
    key: EntityKeySchema.make(`segment-${number}`),
    name: NameSchema.make(name),
    projectId: ProjectIdSchema.make("019c0000-0000-7000-8000-000000000000"),
    revision: 1,
  });

const first = segmentOf(1);
const second = segmentOf(2);
const renamed = segmentOf(1, "New name");

const NamesSchema = Schema.Record(
  Schema.Literals(["1", "2", "3", "4"]),
  Schema.Literals(["", "Partners", "Testers"])
);

const segmentsNamed = (names: typeof NamesSchema.Type) =>
  Arr.map(
    Arr.filter(Record.toEntries(names), ([, name]) => Str.isNonEmpty(name)),
    ([number, name]) => segmentOf(Number(number), name)
  );

const byId = Order.mapInput(
  Order.String,
  ({ id }: { readonly id: string }) => id
);

describe("a live event", () => {
  it("changes nothing if nothing is different", () => {
    const known = [first];

    expect(
      applySegmentsEvent(
        known,
        SegmentsChanged.make({ deleted: [], segments: [], version: "1" })
      )
    ).toBe(known);
  });

  it("forgets everything before a snapshot, but keeps equal segments the same objects", () => {
    const shown = applySegmentsEvent(
      [first, second],
      SegmentsSnapshot.make({ segments: [renamed, segmentOf(2)], version: "2" })
    );

    expect(shown).toStrictEqual([renamed, second]);

    expect(shown[1]).toBe(second);
  });

  it.effect.prop(
    "brings a reader from any state to any other one",
    { after: NamesSchema, before: NamesSchema },
    ({ after, before }) =>
      Effect.sync(() => {
        const known = segmentsNamed(before);
        const wanted = segmentsNamed(after);

        const event = SegmentsChanged.make({
          deleted: Arr.map(
            Arr.filter(
              known,
              ({ id }) => !Arr.some(wanted, (segment) => segment.id === id)
            ),
            ({ id }) => id
          ),
          segments: Arr.filter(
            wanted,
            (segment) => !Arr.contains(known, segment)
          ),
          version: "2",
        });

        expect(Arr.sort(applySegmentsEvent(known, event), byId)).toStrictEqual(
          wanted
        );
      })
  );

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
