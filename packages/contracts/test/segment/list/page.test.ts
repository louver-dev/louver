import { describe, expect, it } from "@effect/vitest";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { segmentPageOf } from "@louver/contracts/segment/list/page";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { createdAt, flagOf, kioskIds } from "#test/setup/overview.ts";

const { environment, jonas, lena, project } = kioskIds;

const staging = EnvironmentIdSchema.make(
  "019c0000-0000-7000-8000-000000000202"
);

const names = new Map<string, string>([[lena, "Lena Hofmann"]]);

const DraftSchema = Schema.Struct({
  changedBy: Schema.Literals(["", jonas, lena]),
  description: Schema.Literals(["", "Everybody in the staff"]),
  included: Schema.Int.check(Schema.isBetween({ maximum: 9, minimum: 0 })),
  name: Schema.Literals([
    "Alte beta 9",
    "Alte beta - Tester",
    "Beta 10",
    "beta 9",
    "beta 9 neu",
    "beta - Tester",
    "Night owls",
    "Ämter",
  ]),
  uses: Schema.Array(Schema.Literals([environment, staging])).check(
    Schema.isMaxLength(5)
  ),
});

type Draft = typeof DraftSchema.Type;

const segmentOf = (
  { changedBy, description, included, name, uses }: Draft,
  index: number
) =>
  SegmentOverviewSchema.make({
    createdAt,
    description: DescriptionSchema.make(description),
    environments: [
      {
        environmentId: environment,
        excluded: 1,
        included,
        revision: 1,
        rules: 2,
        ...(changedBy !== "" && {
          lastChange: { actorId: changedBy, createdAt },
        }),
      },
      {
        environmentId: staging,
        excluded: 0,
        included: 0,
        revision: 0,
        rules: 0,
      },
    ],
    id: SegmentIdSchema.make(
      `019c0000-0000-7000-8000-${Str.padStart(String(index), 12, "0")}`
    ),
    key: EntityKeySchema.make(`key-${index}`),
    name: NameSchema.make(name),
    projectId: project,
    revision: 1,
    uses: Arr.map(uses, (environmentId, place) => ({
      environmentId,
      flagId: flagOf(place + 1).id,
    })),
  });

const queries = {
  "": () => true,
  " ": () => true,
  amter: ({ name }: Draft) => name === "Ämter",
  "beta 9": ({ name }: Draft, index: number) =>
    /beta 9/u.test(name) || (index === 9 && /beta/iu.test(name)),
  "beta - tester": ({ name }: Draft) => /tester/iu.test(name),
  "beta staff": ({ description, name }: Draft) =>
    /beta/iu.test(name) && description !== "",
  "key-2": (_: Draft, index: number) => index === 2,
  staff: ({ description }: Draft) => description !== "",
  ta: () => false,
};

const ranks = new Map<string, readonly string[]>([
  ["beta 9", ["beta 9", "beta 9 neu"]],
  ["beta - tester", ["beta - Tester"]],
]);

const people = {
  "": Option.none(),
  [jonas]: Option.some("Unbekannte Person"),
  [lena]: Option.some("Lena Hofmann"),
};

const { compare } = new Intl.Collator("de", {
  numeric: true,
  sensitivity: "base",
});

const rankFor = (query: string, { name }: Draft) =>
  Option.fromUndefinedOr(ranks.get(query)).pipe(
    Option.map((known) =>
      Option.getOrElse(Arr.findFirstIndex(known, Equal.equals(name)), () => 2)
    ),
    Option.getOrElse(() => 0)
  );

const byName = Order.combine(
  Order.make<{ readonly draft: Draft; readonly key: string }>((one, other) =>
    Num.sign(compare(one.draft.name, other.draft.name))
  ),
  Order.mapInput(Order.String, ({ key }: { readonly key: string }) => key)
);

const named = (name: Draft["name"], index: number) =>
  segmentOf(
    { name, changedBy: "", description: "", included: 0, uses: [] },
    index
  );

describe(segmentPageOf, () => {
  it.effect.prop(
    "has the first rows of all segments that fit: the exact name, then those that start with it, then the rest, each by name",
    {
      drafts: Schema.Array(DraftSchema).check(Schema.isMaxLength(12)),
      isStaging: Schema.Boolean,
      query: Schema.Literals([
        "",
        " ",
        "amter",
        "beta 9",
        "beta - tester",
        "beta staff",
        "key-2",
        "staff",
        "ta",
      ]),
      rows: Schema.Int.check(Schema.isBetween({ maximum: 13, minimum: 1 })),
    },
    ({ drafts, isStaging, query, rows }) =>
      Effect.sync(() => {
        const environmentId = isStaging ? staging : environment;

        const page = segmentPageOf(
          {
            names,
            items: Arr.reverse(
              Arr.map(drafts, (draft, index) => segmentOf(draft, index))
            ),
          },
          { language: "de", projectId: project, environmentId, query, rows }
        );

        const fitting = Arr.sort(
          Arr.map(
            Arr.filter(drafts, (draft, index) => queries[query](draft, index)),
            (draft) => ({ draft, key: `key-${drafts.indexOf(draft)}` })
          ),
          Order.combine(
            Order.mapInput(
              Order.Number,
              ({ draft }: { readonly draft: Draft }) => rankFor(query, draft)
            ),
            byName
          )
        );

        const expected = Arr.map(fitting, ({ draft, key }) => ({
          changedBy: isStaging ? Option.none() : people[draft.changedBy],
          included: isStaging ? 0 : draft.included,
          uses: Arr.filter(draft.uses, (id) => id === environmentId).length,
          key,
        }));

        expect({
          count: page.count,
          rows: Arr.map(page.rows, ({ changedBy, included, key, uses }) => ({
            changedBy,
            included,
            key,
            uses,
          })),
          total: page.total,
        }).toStrictEqual({
          count: fitting.length,
          rows: Arr.take(expected, rows),
          total: drafts.length,
        });
      })
  );

  it("puts the exact key first", () => {
    const { rows } = segmentPageOf(
      {
        items: [
          named("Beta 10", 11),
          named("beta 9", 12),
          named("Night owls", 1),
        ],
        names,
      },
      {
        environmentId: environment,
        language: "de",
        projectId: project,
        query: "KEY 1",
        rows: 50,
      }
    );

    expect(Arr.map(rows, ({ key }) => key)).toStrictEqual([
      "key-1",
      "key-12",
      "key-11",
    ]);
  });

  it("puts a name that starts with the search before the other hits", () => {
    const { rows } = segmentPageOf(
      {
        items: [
          {
            ...named("Night owls", 1),
            description: DescriptionSchema.make("Beta 9"),
          },
          named("Beta 10", 9),
          named("beta 9 neu", 2),
        ],
        names,
      },
      {
        environmentId: environment,
        language: "de",
        projectId: project,
        query: "beta 9",
        rows: 50,
      }
    );

    expect(Arr.map(rows, ({ key }) => key)).toStrictEqual([
      "key-2",
      "key-9",
      "key-1",
    ]);
  });

  it("names the environments of the project, unless it has no segment", () => {
    const question = {
      environmentId: environment,
      language: "en",
      projectId: project,
      query: "nothing fits",
      rows: 50,
    } as const;

    const idsWith = (items: Parameters<typeof segmentPageOf>[0]["items"]) =>
      segmentPageOf({ items, names }, question).environmentIds;

    expect([idsWith([named("Beta 10", 0)]), idsWith([])]).toStrictEqual([
      Option.some([environment, staging]),
      Option.none(),
    ]);
  });
});
