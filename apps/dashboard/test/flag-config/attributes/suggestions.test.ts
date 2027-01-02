import { assert, describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { readValues, writeValues } from "#dashboard/domain/written-values.ts";
import { attributeName } from "#dashboard/flag-config/attributes/known.ts";
import {
  suggestedAttributes,
  toggleValues,
  valueChoices,
} from "#dashboard/flag-config/attributes/suggestions.ts";
import { aboutUser, known } from "#test/flag-config/attributes/described.ts";

const ruleWith = (...conditions: readonly ReturnType<typeof aboutUser>[]) => ({
  conditions,
  id: "r1",
  serve: { type: "variant" as const, variant: "on" },
});

describe(suggestedAttributes, () => {
  it("has each attribute once, and those of the same kind first", () => {
    const written = aboutUser({ attribute: "pla" });

    const suggested = suggestedAttributes(
      {
        config: {
          rules: [
            ruleWith(written, aboutUser({ attribute: "" })),
            ruleWith(aboutUser({ attribute: "plan" })),
            ruleWith(aboutUser({ attribute: "age" })),
          ],
        },
        known: Arr.take(known, 4),
        used: [
          { attribute: "country", kind: "user" },
          { attribute: "city", kind: "shop" },
        ],
      },
      written
    );

    expect(Arr.map(suggested, (one) => attributeName(one))).toStrictEqual([
      "country",
      "level",
      "plan",
      "age",
      "team.seats",
      "shop.city",
    ]);
  });
});

describe(valueChoices, () => {
  it("writes each value so that it stays what the app means", () => {
    expect([
      valueChoices(known, aboutUser({ attribute: "level", text: '"2", 1' })),
      valueChoices(known, aboutUser({ attribute: "trial", text: "false" })),
    ]).toStrictEqual([
      [
        { isPicked: false, value: '"1"' },
        { isPicked: true, value: '"2"' },
      ],
      [
        { isPicked: false, value: "true" },
        { isPicked: true, value: "false" },
      ],
    ]);
  });

  it("has none for another operator or an unknown attribute", () => {
    expect([
      valueChoices(known, aboutUser({ operator: "contains" })),
      valueChoices(known, aboutUser({ attribute: "plna" })),
    ]).toStrictEqual([[], []]);
  });
});

const ValuesSchema = Schema.Array(
  Schema.Union([
    Schema.Boolean,
    Schema.Literals([0, 5, "5", "a, b", "free", "pro", "true"]),
  ])
);

describe(toggleValues, () => {
  it.effect.prop(
    "adds a value at the end, and takes it out again",
    { value: ValuesSchema.value, values: ValuesSchema },
    ({ value, values }) =>
      Effect.sync(() => {
        const others = Arr.filter(values, (other) => other !== value);
        const written = writeValues([value]);
        const added = toggleValues(writeValues(others), written);

        assert.deepStrictEqual(readValues(added), [...others, value]);

        assert.deepStrictEqual(
          readValues(toggleValues(added, written)),
          others
        );
      })
  );
});
