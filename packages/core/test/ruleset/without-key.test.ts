import type {
  AttributeCondition,
  AttributeTest,
} from "@louver/core/ruleset/condition";
import { segmentWithoutKey } from "@louver/core/ruleset/without-key";
import { describe, expect, it } from "vite-plus/test";

const unwanted = { isMeant: () => true, key: "7", kind: "user" };

const withTest = (test: AttributeTest) =>
  ({
    test,
    attribute: "email",
    kind: "user",
    negate: false,
    type: "attribute",
  }) satisfies AttributeCondition;

const segmentWith = (...all: readonly AttributeCondition[]) => ({
  excluded: [],
  included: [],
  rules: all.map((one) => ({ conditions: [one] })),
});

describe(segmentWithoutKey, () => {
  it("only takes out whole values", () => {
    const inside = { operator: "contains", values: ["77", "a7"] } as const;

    expect(
      segmentWithoutKey(
        segmentWith(
          withTest(inside),
          withTest({ ...inside, values: ["7", ...inside.values] })
        ),
        unwanted
      )
    ).toStrictEqual(segmentWith(withTest(inside), withTest(inside)));
  });

  it("leaves a condition that is not meant", () => {
    const segment = segmentWith(
      withTest({ operator: "startsWith", values: ["7"] })
    );

    expect(
      segmentWithoutKey(segment, { ...unwanted, isMeant: () => false })
    ).toStrictEqual(segment);
  });
});
