import { describe, expect, it } from "@effect/vitest";
import {
  FlagsDraftSchema,
  flagOf,
  flagsOf,
} from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { jumpList } from "../../src/domain/jump-list.ts";
import { production } from "../setup/kiosk.ts";

const first = flagOf(1);
const second = flagOf(2);
const third = flagOf(3);

const flags = [
  first,
  second,
  third,
  ...Arr.makeBy(6, (index) => flagOf(index + 4)),
];

const jump = (options: Partial<Parameters<typeof jumpList>[0]>) => {
  const { groups, total } = jumpList({
    current: Option.none(),
    environmentId: production.id,
    flags,
    language: "en",
    nameOf: () => Str.empty,
    opened: [],
    query: "",
    ...options,
  });

  return {
    groups: Arr.map(groups, ({ kind, rows }) => ({
      keys: Arr.map(rows, ({ flag }) => flag.key),
      kind,
    })),
    total,
  };
};

describe(jumpList, () => {
  it("offers what a person opened, then what changed, without the open flag", () => {
    const { groups } = jump({
      current: Option.some(first.key),
      opened: [first.key, third.key],
    });

    expect(groups).toStrictEqual([
      { keys: ["flag-3"], kind: "opened" },
      {
        keys: ["flag-2", "flag-4", "flag-5", "flag-6", "flag-7"],
        kind: "changed",
      },
    ]);
  });

  it("shows the best results of a search, and counts them all", () => {
    expect(jump({ query: "flag" })).toStrictEqual({
      groups: [
        {
          keys: Arr.map(Arr.take(flags, 7), ({ key }) => key),
          kind: "hits",
        },
      ],
      total: 9,
    });
  });

  it("puts the open flag last in a search", () => {
    const { groups } = jump({
      current: Option.some(first.key),
      flags: [first, second],
      query: "flag",
    });

    expect(groups).toStrictEqual([
      { keys: ["flag-2", "flag-1"], kind: "hits" },
    ]);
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

        const { groups } = jump({
          current: Option.some(current),
          flags: flagsOf(drafts),
          opened: Arr.map(openedNumbers, (number) => flagOf(number).key),
          query,
        });

        const keys = Arr.flatMap(groups, (group) => group.keys);

        expect(Arr.dedupe(keys)).toStrictEqual(keys);

        expect(Arr.contains(keys, current) && Str.isEmpty(query)).toBe(false);

        expect(keys.length).toBeLessThanOrEqual(7);
      })
  );
});
