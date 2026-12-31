import { describe, expect, it } from "@effect/vitest";
import { findUses } from "@louver/contracts/flag/list/find-uses";
import { flagOf, kioskIds } from "@louver/contracts/test-overview";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";

const { environment: environmentId } = kioskIds;

const flags = [
  flagOf(1, { name: NameSchema.make("New checkout") }),
  flagOf(2, { description: DescriptionSchema.make("For the checkout") }),
  flagOf(3, { name: NameSchema.make("Checkout für alle") }),
  flagOf(4, { name: NameSchema.make("Checkout button") }),
];

const users = Arr.take(flags, 3);

const segment = {
  environments: [{ environmentId }],
  uses: Arr.map(users, ({ id }) => ({ environmentId, flagId: id })),
};

const found = (query: string, rows = 10) =>
  Arr.map(
    findUses(segment, flags, { onlyOn: false, query, rows }),
    ({ count, flags: rowsThere, total }) => ({
      count,
      total,
      keys: Arr.map(rowsThere, ({ key }) => key),
    })
  );

describe(findUses, () => {
  it.each([
    { keys: ["flag-1", "flag-3"], query: "checkout" },
    { keys: ["flag-3"], query: "FUR check" },
    { keys: ["flag-2"], query: "flag-2" },
    { keys: [], query: "button" },
    { keys: ["flag-1", "flag-2", "flag-3"], query: " " },
  ])("finds by name and key with the search $query", ({ keys, query }) => {
    expect(found(query)).toStrictEqual([
      { keys, count: keys.length, total: users.length },
    ]);
  });

  it("counts every flag that the search finds, not only the first rows", () => {
    expect(found("checkout", 1)).toStrictEqual([
      { count: 2, keys: ["flag-1"], total: 3 },
    ]);
  });
});
