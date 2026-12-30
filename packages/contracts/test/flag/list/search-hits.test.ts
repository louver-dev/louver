import { describe, expect, it } from "@effect/vitest";
import { hitsOf } from "@louver/contracts/flag/list/search-hits";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  FlagsDraftSchema,
  flagOf,
  flagsOf,
  kioskIds,
} from "#test/setup/overview.ts";

const first = flagOf(1);
const second = flagOf(2);
const third = flagOf(3);

const nine = Arr.makeBy(9, (index) => flagOf(index + 1));

const search = (
  question: Partial<Parameters<typeof hitsOf>[1]>,
  flags: Parameters<typeof hitsOf>[0]["flags"] = nine
) => {
  const { groups, total } = hitsOf(
    { flags, names: new Map() },
    {
      environmentId: kioskIds.environment,
      language: "en",
      opened: [],
      projectId: kioskIds.project,
      query: "",
      ...question,
    }
  );

  return {
    groups: Arr.map(groups, ({ kind, rows }) => ({
      keys: Arr.map(rows, ({ key }) => key),
      kind,
    })),
    total,
  };
};

describe(hitsOf, () => {
  it("offers what a person opened, then what changed, without the open flag", () => {
    expect(
      search({ current: first.key, opened: [first.key, third.key] }).groups
    ).toStrictEqual([
      { keys: ["flag-3"], kind: "opened" },
      {
        keys: ["flag-2", "flag-4", "flag-5", "flag-6", "flag-7"],
        kind: "changed",
      },
    ]);
  });

  it("shows the best results of a search, and counts them all", () => {
    expect(search({ query: "flag" })).toStrictEqual({
      groups: [
        { keys: Arr.map(Arr.take(nine, 7), ({ key }) => key), kind: "hits" },
      ],
      total: 9,
    });
  });

  it("puts the open flag last in a search", () => {
    expect(
      search({ current: first.key, query: "flag" }, [first, second]).groups
    ).toStrictEqual([{ keys: ["flag-2", "flag-1"], kind: "hits" }]);
  });

  it.effect.prop(
    "never offers a flag twice, and the open flag only in a search",
    {
      currentNumber: Schema.Literals([1, 2, 3]),
      drafts: FlagsDraftSchema,
      openedNumbers: Schema.Array(Schema.Literals([1, 2, 3, 4, 5])).check(
        Schema.isUnique()
      ),
      query: Schema.Literals(["", "cart"]),
    },
    ({ currentNumber, drafts, openedNumbers, query }) =>
      Effect.sync(() => {
        const current = flagOf(currentNumber).key;

        const { groups } = search(
          {
            opened: Arr.map(openedNumbers, (number) => flagOf(number).key),
            current,
            query,
          },
          flagsOf(drafts)
        );

        const keys = Arr.flatMap(groups, (group) => group.keys);

        expect(Arr.dedupe(keys)).toStrictEqual(keys);

        expect(keys.includes(current) && query === "").toBe(false);

        expect(keys.length).toBeLessThanOrEqual(7);
      })
  );
});
