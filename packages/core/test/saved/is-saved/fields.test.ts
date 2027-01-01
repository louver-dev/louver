import { nothingSaved } from "@louver/core/saved";
import { isSaved } from "@louver/core/saved/is-saved";
import { describe, expect, it } from "vite-plus/test";

import { serve } from "#test/setup/rulesets.ts";
import { problemsOf, withFlag } from "#test/setup/saved.ts";

const sdkKey = {
  createdAt: "2027-01-01T09:30:00.000Z",
  hash: "0".repeat(64),
  kind: "server",
  lastCharacters: "0a1B",
  name: "Shop",
};

const inSegment = {
  attribute: "plan",
  kind: "user",
  negate: false,
  test: { operator: "in", values: ["pro"] },
  type: "attribute",
};

const segment = {
  description: "",
  excluded: [],
  included: [],
  name: "Testers",
  rules: [{ conditions: [inSegment] }],
};

describe(isSaved, () => {
  it("accepts an SDK key and a segment", () => {
    expect(
      problemsOf({
        ...nothingSaved,
        sdkKeys: { "key-1": sdkKey },
        segments: { testers: segment },
      })
    ).toStrictEqual([]);
  });

  it.each([
    { operator: "contains", values: [] },
    { operator: "contains", values: [""] },
    { operator: "in", values: [{}] },
    { operator: "in", values: [Number.NaN] },
    { operator: "lessThan", value: Number.NaN },
    { operator: "lessThan", value: "1" },
    { operator: "constructor", values: ["a"] },
    { operator: "exists", values: ["a"] },
  ])("refuses a rule with the test %j", (test) => {
    const { checkout } = withFlag({}).flags;

    const rule = {
      conditions: [{ ...inSegment, test }],
      id: "pro",
      serve: serve("first"),
    };

    const flags = { checkout: { ...checkout, rules: [rule] } };

    expect(problemsOf({ ...nothingSaved, flags })).toHaveLength(1);
  });

  it.each([
    { salt: "" },
    { maintainer: 17 },
    { on: "true" },
    { targets: [{ keys: [""], kind: "user", variant: "first" }] },
    { targets: [{ keys: ["ada"], kind: "a b", variant: "first" }] },
  ])("refuses a flag with %j", (part) => {
    const { checkout } = withFlag({}).flags;
    const flags = { checkout: { ...checkout, ...part } };

    expect(problemsOf({ ...nothingSaved, flags })).toHaveLength(1);
  });

  it("refuses a property that every object in JavaScript knows", () => {
    const { checkout } = withFlag({}).flags;
    const flags = { checkout: { ...checkout, constructor: "Checkout" } };

    expect(problemsOf({ ...nothingSaved, flags })).toHaveLength(1);
  });

  it("refuses the id of a variant that has no form of a key", () => {
    const { variants } = withFlag({}).flags.checkout;

    expect(
      problemsOf(
        withFlag({ variants: [...variants, { id: "dark blue", value: 1 }] })
      )
    ).toHaveLength(1);
  });

  it.each([
    { name: "" },
    { description: 1 },
    { included: [{ keys: [""], kind: "user" }] },
    {
      rules: [
        { conditions: [{ negate: false, segment: "vip", type: "segment" }] },
      ],
    },
  ])("refuses a segment with %j", (part) => {
    const segments = { testers: { ...segment, ...part } };

    expect(problemsOf({ ...nothingSaved, segments })).not.toStrictEqual([]);
  });

  it.each([2 ** 53, 1.5, Number.NaN])("refuses the version %s", (version) => {
    expect(problemsOf({ ...nothingSaved, version })).toStrictEqual([
      "version is not a whole number of 0 or more",
    ]);
  });

  it.each([
    { createdAt: "2027-01-01" },
    { createdAt: "soon" },
    { hash: "0".repeat(63) },
    { hash: "0".repeat(65) },
    { hash: "A".repeat(64) },
    { kind: "admin" },
    { lastCharacters: "abc" },
    { name: "" },
    { secret: "louver_server_1" },
  ])("refuses an SDK key with %j", (part) => {
    const sdkKeys = { "key-1": { ...sdkKey, ...part } };

    expect(problemsOf({ ...nothingSaved, sdkKeys })).toHaveLength(1);
  });

  it.each([
    { name: "a date", value: new Date(0) },
    { name: "a map", value: new Map() },
    { name: "undefined", value: Array.from({ length: 1 }) },
    { name: "NaN", value: [Number.NaN] },
  ])("refuses $name in the value of a variant", ({ value }) => {
    const { checkout } = withFlag({}).flags;
    const variants = [{ id: "off", value }];
    const flags = { checkout: { ...checkout, variants } };

    expect(problemsOf({ ...nothingSaved, flags })).toContain(
      "flags.checkout.variants[0].value has a part that JSON cannot hold, such as undefined, NaN or a Date"
    );
  });
});
