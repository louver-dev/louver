import { describe, expect, it } from "@effect/vitest";
import { FilterNameSchema } from "@louver/contracts/flag/list/question";
import { nobody } from "@louver/contracts/flag/maintainer";
import {
  FlagsDraftSchema,
  flagOf,
  flagsOf,
  serves,
} from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { listFlags } from "../../src/domain/flag-list.ts";
import {
  ListSearchSchema,
  regrouped,
  sortedBy,
} from "../../src/domain/list-search.ts";
import type { ListSearch } from "../../src/domain/list-search.ts";
import type { Flags } from "../../src/domain/live-flags.ts";
import { jonas, lena, production } from "../setup/kiosk.ts";

const changedOn = (day: number) => ({
  lastChange: {
    actorId: lena.id,
    createdAt: DateTime.toDateUtc(
      DateTime.makeUnsafe(`2026-02-0${day}T00:00:00Z`)
    ),
  },
});

const flags = [
  flagOf(1, {
    environments: [serves(changedOn(1))],
    name: NameSchema.make("Cart 10"),
    tags: ["Checkout"],
  }),
  flagOf(2, {
    environments: [serves(changedOn(3))],
    maintainerId: jonas.id,
    name: NameSchema.make("cart 9"),
    tags: ["App", "Checkout"],
  }),
  flagOf(3, {
    environments: [serves({ ...changedOn(2), on: false })],
    maintainerId: nobody,
    name: NameSchema.make("Gift for the cart"),
  }),
  flagOf(4, { name: NameSchema.make("Search"), tags: ["App"] }),
];

const start: ListSearch = {
  group: "auto",
  maintainer: [],
  query: "",
  sort: ["", "auto"],
  state: [],
  tag: [],
};

const list = (search: Partial<ListSearch> = {}, listed: Flags = flags) =>
  listFlags({
    flags: listed,
    environmentId: production.id,
    language: "en",
    nameOf: (id) =>
      Arr.findFirst([jonas, lena], (person) => person.id === id).pipe(
        Option.map(({ name }) => name),
        Option.getOrElse(() => "")
      ),
    search: { ...start, ...search },
  });

const keysOf = ({ groups }: ReturnType<typeof list>) =>
  Arr.map(groups, ({ rows }) => Arr.map(rows, ({ flag }) => flag.key));

const SearchDraftSchema = Schema.Struct({
  maintainer: Schema.Array(Schema.Literals([jonas.id, ""])),
  query: Schema.Literals(["", "cart", "app"]),
  state: Schema.Array(Schema.Literals(["on", "off", "new"])),
  tag: Schema.Array(Schema.Literals(["App", "Checkout", "Gone"])),
});

const ArrangementSchema = Schema.toType(
  Schema.Struct(Struct.pick(ListSearchSchema.fields, ["group", "sort"]))
);

describe("the flag list", () => {
  it("starts in groups by state, the last change first, and leaves out empty groups", () => {
    expect(keysOf(list())).toStrictEqual([
      ["flag-2", "flag-1"],
      ["flag-3"],
      ["flag-4"],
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
      expect(keysOf(list({ sort }))).toStrictEqual([keys]);
    }
  );

  it("puts the best hit first in a search, until a person sorts", () => {
    expect(keysOf(list({ query: "cart" }))).toStrictEqual([
      ["flag-2", "flag-1", "flag-3"],
    ]);

    expect(keysOf(list({ query: "cart", sort: ["-", "name"] }))).toStrictEqual([
      ["flag-3", "flag-1", "flag-2"],
    ]);

    expect(keysOf(list({ group: "state", query: "cart" }))).toStrictEqual([
      ["flag-2", "flag-1"],
      ["flag-3"],
    ]);
  });

  it("takes one value of a filter and all filters, and says how many flags they hide", () => {
    const { beyond, count, filters } = list({
      query: "cart",
      state: ["on", "new"],
      tag: ["App"],
    });

    expect({ beyond, count }).toStrictEqual({ beyond: 2, count: 1 });

    expect(filters.tag).toStrictEqual([
      { count: 1, isPicked: true, value: "App" },
      { count: 2, isPicked: false, value: "Checkout" },
    ]);

    expect(filters.maintainer).toStrictEqual([
      { count: 1, isPicked: false, value: jonas.id },
      { count: 0, isPicked: false, value: lena.id },
      { count: 0, isPicked: false, value: "" },
    ]);
  });

  it("still shows a picked value that no flag has any more", () => {
    expect(list({ tag: ["Gone"] }).filters.tag).toContainEqual({
      count: 0,
      isPicked: true,
      value: "Gone",
    });
  });

  it.effect.prop(
    "says at each option how many flags a person gets with it",
    { drafts: FlagsDraftSchema, search: SearchDraftSchema },
    ({ drafts, search }) =>
      Effect.sync(() => {
        const listed = flagsOf(drafts);
        const { filters } = list(search, listed);

        const promised = Arr.flatMap(FilterNameSchema.literals, (filter) =>
          Arr.map(filters[filter], ({ count }) => count)
        );

        const given = Arr.flatMap(FilterNameSchema.literals, (filter) =>
          Arr.map(
            filters[filter],
            ({ value }) => list({ ...search, [filter]: [value] }, listed).count
          )
        );

        expect(promised).toStrictEqual(given);
      })
  );

  it.effect.prop(
    "shows the same flags in every order and grouping",
    {
      arrangement: ArrangementSchema,
      drafts: FlagsDraftSchema,
      search: SearchDraftSchema,
    },
    ({ arrangement, drafts, search }) =>
      Effect.sync(() => {
        const listed = flagsOf(drafts);

        const sortedKeys = (found: ReturnType<typeof list>) =>
          Arr.sort(Arr.flatten(keysOf(found)), Order.String);

        expect(
          sortedKeys(list({ ...search, ...arrangement }, listed))
        ).toStrictEqual(sortedKeys(list(search, listed)));
      })
  );
});

describe(sortedBy, () => {
  it("sorts in the usual direction first, and turns it around with the next press", () => {
    const byShare = { ...start, ...sortedBy(start, "share") };

    expect(byShare.sort).toStrictEqual(["-", "share"]);

    expect(sortedBy(byShare, "share").sort).toStrictEqual(["", "share"]);

    expect(sortedBy(byShare, "name").sort).toStrictEqual(["", "name"]);
  });
});

describe(regrouped, () => {
  it("turns the groups off and on, and keeps the order", () => {
    const flat = { ...start, ...regrouped(start) };

    expect(flat).toMatchObject({ group: "auto", sort: ["-", "changed"] });

    expect(regrouped(flat)).toStrictEqual({
      group: "state",
      sort: ["-", "changed"],
    });
  });
});
