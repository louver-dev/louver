import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import { jumpList } from "../../src/domain/jump-list.ts";
import { production } from "../setup/kiosk.ts";
import { flagOf } from "../setup/overview.ts";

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
});
