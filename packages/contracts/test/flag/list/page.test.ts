import { describe, expect, it } from "@effect/vitest";
import type { KnownFlags } from "@louver/contracts/flag/list/arrange";
import { filterOptions, pageOf } from "@louver/contracts/flag/list/page";
import { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { nobody } from "@louver/contracts/flag/maintainer";
import { NameSchema } from "@louver/contracts/text";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import {
  FlagsDraftSchema,
  flagOf,
  flagsOf,
  kioskIds,
  serves,
} from "#test/setup/overview.ts";
import { plainList } from "#test/setup/plain-list.ts";

const { environment, jonas, lena, project } = kioskIds;

const changedOn = (day: number) => ({
  lastChange: {
    actorId: lena,
    createdAt: DateTime.toDateUtc(
      DateTime.makeUnsafe(`2026-02-0${day}T00:00:00Z`)
    ),
  },
});

const names = new Map<string, string>([
  [jonas, "Jonas Öztürk"],
  [lena, "Lena Hofmann"],
]);

const shop = {
  flags: [
    flagOf(1, {
      environments: [serves(changedOn(1))],
      name: NameSchema.make("Cart 10"),
      tags: ["Checkout"],
    }),
    flagOf(2, {
      environments: [serves(changedOn(3))],
      maintainerId: jonas,
      name: NameSchema.make("cart 9"),
      tags: ["App", "Checkout"],
    }),
    flagOf(3, {
      environments: [serves({ ...changedOn(2), on: false })],
      maintainerId: nobody,
      name: NameSchema.make("Gift for the cart"),
    }),
    flagOf(4, { name: NameSchema.make("Search"), tags: ["App"] }),
  ],
  names,
} satisfies KnownFlags;

const everything = {
  environmentId: environment,
  group: "auto",
  language: "en",
  maintainer: [],
  projectId: project,
  query: "",
  sort: ["", "auto"],
  state: [],
  tag: [],
} satisfies typeof FlagQuestionSchema.Type;

const optionsFor = (
  known: KnownFlags,
  filter: "maintainer" | "tag",
  text: string
) => filterOptions(known, { ...everything, filter, text });

const list = (
  question: Partial<typeof FlagQuestionSchema.Type> = {},
  known: KnownFlags = shop
) => pageOf(known, { ...everything, ...question, rows: 50 });

const keysOf = ({ rows }: ReturnType<typeof list>) =>
  Arr.map(rows, ({ key }) => key);

const withTags = (tags: readonly string[]) => ({
  flags: Arr.map(tags, (tag, index) => flagOf(index + 1, { tags: [tag] })),
  names,
});

const manyTags = withTags(Arr.makeBy(150, (index) => `Tag ${index + 1}`));

const personId = (number: number) => UserIdSchema.make(`person-${number}`);

const withPeople = (people: readonly string[]) => ({
  flags: [
    flagOf(1, { maintainerId: nobody }),
    ...Arr.map(people, (_, index) =>
      flagOf(index + 2, { maintainerId: personId(index + 1) })
    ),
  ],
  names: new Map(Arr.map(people, (name, index) => [personId(index + 1), name])),
});

const longer = Arr.makeBy(101, (index) => `Tag of Sam ${index}`);
const sameName = Arr.replicate("Sam", 130);

const sameTag = Arr.makeBy(
  130,
  (index) => `Tag${Str.repeat("-", index % 26)}${Str.repeat("_", index / 26)}`
);

const manyPeople = withPeople(
  Arr.makeBy(150, (index) => `Person ${index + 1}`)
);

const FilterDraftSchema = Schema.Struct({
  ...Struct.pick(FlagQuestionSchema.fields, ["group", "language", "state"]),
  maintainer: Schema.Array(Schema.Literals([jonas, lena, ""])),
  query: Schema.Literals(["", " ", "cart", "app", "cart app", "jonas"]),
  sort: Schema.toType(FlagQuestionSchema.fields.sort),
  tag: Schema.Array(Schema.Literals(["App", "Checkout", "Gone"])),
});

describe(pageOf, () => {
  it.effect.prop(
    "has the first rows of the whole list, and its groups and counts",
    {
      drafts: FlagsDraftSchema,
      filters: FilterDraftSchema,
      isKnown: Schema.Boolean,
      rows: Schema.Int.check(Schema.isBetween({ maximum: 12, minimum: 1 })),
    },
    ({ drafts, filters, isKnown, rows }) =>
      Effect.sync(() => {
        const known = {
          flags: flagsOf(drafts),
          names: isKnown ? names : new Map([[lena, "Lena Hofmann"]]),
        };

        const question = { ...everything, ...filters };
        const page = pageOf(known, { ...question, rows });
        const whole = plainList(known, question);

        const countsOf = ({ options }: typeof page.tags) =>
          Arr.map(options, Struct.pick(["count", "value"]));

        expect({
          ...Struct.pick(page, [
            "beyond",
            "count",
            "groups",
            "isGrouped",
            "sort",
            "states",
            "total",
          ]),
          keys: keysOf(page),
          maintainers: countsOf(page.maintainers),
          tags: countsOf(page.tags),
        }).toStrictEqual({
          ...Struct.omit(whole, ["keys", "states"]),
          count: whole.keys.length,
          keys: Arr.take(whole.keys, rows),
          states: Record.fromEntries(
            Arr.map(whole.states, ({ count, value }) => [value, count] as const)
          ),
          total: drafts.length,
        });
      })
  );

  it("starts in groups by state, the last change first, and leaves out empty groups", () => {
    const page = list();

    expect(page.groups).toStrictEqual([
      { count: 2, state: Option.some("on") },
      { count: 1, state: Option.some("off") },
      { count: 1, state: Option.some("new") },
    ]);

    expect(keysOf(page)).toStrictEqual([
      "flag-2",
      "flag-1",
      "flag-3",
      "flag-4",
    ]);
  });

  it.each([
    { keys: ["flag-2", "flag-1", "flag-3", "flag-4"], sort: ["", "name"] },
    { keys: ["flag-4", "flag-3", "flag-1", "flag-2"], sort: ["-", "name"] },
    {
      keys: ["flag-2", "flag-1", "flag-4", "flag-3"],
      sort: ["", "maintainer"],
    },
    {
      keys: ["flag-1", "flag-4", "flag-2", "flag-3"],
      sort: ["-", "maintainer"],
    },
    { keys: ["flag-3", "flag-2", "flag-1", "flag-4"], sort: ["", "share"] },
    { keys: ["flag-2", "flag-4", "flag-1", "flag-3"], sort: ["", "tag"] },
  ] as const)(
    "sorts by $sort, and what is missing comes last",
    ({ keys, sort }) => {
      expect(keysOf(list({ sort }))).toStrictEqual(keys);
    }
  );

  it("names the best hit of a search, also when it is not in the first rows", () => {
    const { best, rows } = pageOf(shop, {
      ...everything,
      query: "gift",
      rows: 1,
    });

    expect(best).toStrictEqual(Option.some("flag-3"));

    expect(rows).toHaveLength(1);

    expect(list().best).toStrictEqual(Option.none());
  });

  it("says who changed and who looks after a flag, also when nobody knows them", () => {
    const { rows } = list(
      { sort: ["", "name"] },
      { ...shop, names: new Map() }
    );

    expect(
      Arr.map(rows, Struct.pick(["changedBy", "maintainer"]))
    ).toStrictEqual([
      {
        changedBy: Option.some("Unknown person"),
        maintainer: "Unknown person",
      },
      {
        changedBy: Option.some("Unknown person"),
        maintainer: "Unknown person",
      },
      { changedBy: Option.some("Unknown person"), maintainer: "" },
      { changedBy: Option.none(), maintainer: "Unknown person" },
    ]);
  });

  it("counts the flags of a tag that has the name of a property", () => {
    const { tags } = list(
      { query: "cart" },
      { ...shop, flags: [flagOf(1, { tags: ["constructor"] })] }
    );

    expect(tags.options).toStrictEqual([
      { count: 0, label: "constructor", value: "constructor" },
    ]);
  });

  it("has the first tags and the picked ones, and says how many there are", () => {
    const { tags } = list({ tag: ["Tag 77"] }, manyTags);

    expect(tags.total).toBe(150);

    expect(Arr.map(tags.options, ({ value }) => value)).toStrictEqual([
      ...Arr.makeBy(20, (index) => `Tag ${index + 1}`),
      "Tag 77",
    ]);
  });
});

describe(filterOptions, () => {
  it("finds the options whose label has the text", () => {
    expect(optionsFor(manyTags, "tag", "tag 15")).toStrictEqual({
      options: [
        { count: 1, label: "Tag 15", value: "Tag 15" },
        { count: 1, label: "Tag 150", value: "Tag 150" },
      ],
      total: 2,
    });

    expect(optionsFor(manyTags, "tag", "").options).toHaveLength(100);
  });

  it.each(["checkout", "Checkout ", "check-out"])(
    "has the option %s first when a person types it, however many others fit",
    (text) => {
      const wanted = Str.trim(text);
      const others = Arr.makeBy(101, (index) => `A${index} ${wanted}`);

      const { options, total } = optionsFor(
        withTags([...others, `${wanted} first`, wanted]),
        "tag",
        text
      );

      expect([
        ...Arr.map(Arr.take(options, 2), ({ value }) => value),
        options.length,
        total,
      ]).toStrictEqual([wanted, `${wanted} first`, 101, 103]);
    }
  );

  it.each([
    ["maintainer", "sam", withPeople([...longer, ...sameName])],
    ["tag", "tag", withTags([...longer, ...sameTag])],
  ] as const)(
    "offers every %s that is the text %j, before the first 100 others",
    (filter, text, known) => {
      const { options } = optionsFor(known, filter, text);

      const lengths = Arr.map(options, ({ label }) =>
        Arr.length(Str.split(" ")(label))
      );

      expect(Arr.take(lengths, 130)).toStrictEqual(Arr.replicate(1, 130));

      expect(
        Arr.filter(options, ({ label }) => Str.includes(" ")(label))
      ).toHaveLength(100);
    }
  );

  it("always offers the flags that nobody looks after", () => {
    const { maintainers } = list({}, manyPeople);

    const found = optionsFor(manyPeople, "maintainer", "person");

    expect(
      Arr.map([maintainers, found], ({ options, total }) => [
        options.length,
        Arr.last(options),
        total,
      ])
    ).toStrictEqual(
      Arr.map([21, 101], (length) => [
        length,
        Option.some({ count: 1, label: "", value: "" }),
        151,
      ])
    );
  });
});
