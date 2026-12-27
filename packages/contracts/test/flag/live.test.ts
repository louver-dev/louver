import { assert, describe, expect, it } from "@effect/vitest";
import {
  LiveFlagsSchema,
  LivePartsSchema,
  applyLiveEvent,
} from "@louver/contracts/flag/live";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Order from "effect/Order";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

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

const NamesSchema = Schema.Record(
  Schema.Literals(["1", "2", "3", "4"]),
  Schema.Literals(["", "Checkout", "Search"])
);

const flagsNamed = (names: typeof NamesSchema.Type) =>
  Arr.map(
    Arr.filter(Record.toEntries(names), ([, name]) => Str.isNonEmpty(name)),
    ([number, name]) => flagOf(Number(number), name)
  );

const SentSchema = LiveFlagsSchema.pipe(
  Schema.toCodecJson,
  Schema.fromJsonString
);

const byId = Order.mapInput(
  Order.String,
  ({ id }: { readonly id: string }) => id
);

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

  it.effect.prop(
    "brings a reader from any state to any other one",
    { after: NamesSchema, before: NamesSchema },
    ({ after, before }) =>
      Effect.sync(() => {
        const known = flagsNamed(before);
        const wanted = flagsNamed(after);

        const event = Changed.make({
          deleted: Arr.map(
            Arr.filter(
              known,
              ({ id }) => !Arr.some(wanted, (flag) => flag.id === id)
            ),
            ({ id }) => id
          ),
          flags: Arr.filter(wanted, (flag) => !Arr.contains(known, flag)),
        });

        expect(Arr.sort(applyLiveEvent(known, event), byId)).toStrictEqual(
          wanted
        );
      })
  );

  it.effect.prop(
    "arrives as it was sent",
    { event: LiveFlagsSchema },
    ({ event }) =>
      Effect.gen(function* () {
        const text = yield* Schema.encodeEffect(SentSchema)(event);
        const arrived = yield* Schema.decodeEffect(SentSchema)(text);

        assert.isTrue(Equal.equals(arrived, event));
      })
  );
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
