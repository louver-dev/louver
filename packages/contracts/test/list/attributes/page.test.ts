import { describe, expect, it } from "@effect/vitest";
import { attributesPageOf } from "@louver/contracts/list/attributes/page";
import * as Arr from "effect/Array";

const known = Arr.map(
  [
    { attribute: "billingPlan", kind: "team", values: [] },
    { attribute: "country", kind: "user", values: ["Österreich"] },
    { attribute: "plan", kind: "user", values: ["free", "pro"] },
    { attribute: "planned", kind: "user", values: [] },
  ],
  (one) => ({ ...one, sources: ["app" as const], types: [] })
);

const namesFor = (query: string, rows = 10) => {
  const page = attributesPageOf(known, { query, rows });

  return {
    ...page,
    rows: Arr.map(page.rows, ({ attribute }) => attribute),
  };
};

describe(attributesPageOf, () => {
  it("keeps the order of the attributes without a search", () => {
    expect(namesFor("", 2)).toStrictEqual({
      count: 4,
      rows: ["billingPlan", "country"],
      total: 4,
    });
  });

  it("finds a name, and the best match comes first", () => {
    expect(namesFor("PLAN")).toStrictEqual({
      count: 3,
      rows: ["plan", "planned", "billingPlan"],
      total: 4,
    });
  });

  it("finds a kind and a value", () => {
    expect([namesFor("team").rows, namesFor("osterreich").rows]).toStrictEqual([
      ["billingPlan"],
      ["country"],
    ]);
  });
});
