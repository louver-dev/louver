import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";

import { knownFor } from "#dashboard/flag-config/attributes/known.ts";
import { operatorItems } from "#dashboard/flags/editor/condition/operator-choices.ts";
import { aboutUser, known } from "#test/flag-config/attributes/described.ts";
import { english } from "#test/setup/translators.ts";

const offered = (written: Parameters<typeof aboutUser>[0]) => {
  const condition = aboutUser(written);

  return Arr.map(
    operatorItems(english, condition, knownFor(known, condition)),
    ({ value }) => value
  );
};

const both = (operators: readonly string[]) =>
  Arr.flatMap(operators, (operator) => [`${operator}.is`, `${operator}.not`]);

const forTexts = ["contains", "startsWith", "endsWith"];

const forNumbers = [
  "greaterThanOrEqual",
  "greaterThan",
  "lessThanOrEqual",
  "lessThan",
];

describe(operatorItems, () => {
  it.each([
    { attribute: "plan", more: forTexts },
    { attribute: "seats", more: forNumbers },
    { attribute: "size", more: [...forTexts, ...forNumbers] },
    { attribute: "trial", more: [] },
    { attribute: "unknown", more: [...forTexts, ...forNumbers] },
  ])("offers for $attribute what fits it", ({ attribute, more }) => {
    expect(offered({ attribute })).toStrictEqual(
      both(["in", ...more, "exists"])
    );
  });

  it("keeps the operator that the condition has", () => {
    expect(offered({ attribute: "trial", operator: "lessThan" })).toStrictEqual(
      both(["in", "lessThan", "exists"])
    );
  });
});
