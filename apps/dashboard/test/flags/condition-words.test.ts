import { assert, describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { EditableConditionSchema } from "#dashboard/flag-config/editable/condition.ts";
import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import { conditionsText } from "#dashboard/flags/condition-words.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import { english, german } from "#test/setup/translators.ts";

const options = (i18n: Translator) => ({
  i18n,
  segmentName: (key: string) => key,
});

const inBoth = (condition: EditableCondition) =>
  Arr.map([english, german], (i18n) =>
    conditionsText([condition], options(i18n))
  );

const country: Extract<EditableCondition, { readonly type: "attribute" }> = {
  attribute: "country",
  kind: "user",
  negate: false,
  operator: "in",
  text: "DE, AT",
  type: "attribute",
};

const beta: EditableCondition = {
  negate: false,
  segment: "beta",
  type: "segment",
};

const { operator } = EditableConditionSchema.members[0].fields;

describe(conditionsText, () => {
  it.effect.prop(
    "names the attribute or the segment of every condition in both languages",
    { condition: EditableConditionSchema },
    ({ condition }) =>
      Effect.sync(() => {
        const chosen =
          condition.type === "segment"
            ? condition.segment
            : condition.attribute;

        for (const sentence of inBoth(condition)) {
          assert.include(sentence, Str.trim(chosen));
        }
      })
  );

  it.each([english, german])(
    "has other words for each operator and its opposite in $language",
    (i18n) => {
      const sentences = Arr.flatMap(operator.literals, (tested) =>
        Arr.map([true, false], (negate) =>
          conditionsText(
            [{ ...country, negate, operator: tested, text: "5" }],
            options(i18n)
          )
        )
      );

      expect(Arr.dedupe(sentences)).toHaveLength(2 * operator.literals.length);

      expect(Arr.join(sentences, " ")).not.toMatch(/\{\{|operator\./u);
    }
  );

  it("reads like a sentence", () => {
    const old = {
      ...country,
      attribute: "age",
      kind: "organization",
      operator: "greaterThanOrEqual",
      text: "10",
    } as const;

    expect(conditionsText([country, old], options(german))).toBe(
      "country ist DE oder AT und organization.age ist mindestens 10"
    );

    expect(conditionsText([{ ...beta, negate: true }], options(english))).toBe(
      "Segment is not beta"
    );
  });

  it("leaves a text alone that looks like a part of a translation", () => {
    expect(
      inBoth({ ...country, attribute: "{{values}}", text: "$t(flag.title)" })
    ).toStrictEqual([
      "{{values}} is $t(flag.title)",
      "{{values}} ist $t(flag.title)",
    ]);
  });

  it("puts quotes around a part of a text that has a comma or a space at its edge", () => {
    expect(
      inBoth({ ...country, operator: "contains", text: '"a, b", " c", d' })
    ).toStrictEqual([
      'country contains "a, b", " c", or d',
      'country enthält "a, b", " c" oder d',
    ]);
  });

  it("puts a dot where something is missing", () => {
    expect(inBoth({ ...country, attribute: "", text: "" })).toStrictEqual([
      "… is …",
      "… ist …",
    ]);
  });

  it("names some values and counts the others", () => {
    const text = "a, b, c, d, e";

    const sentence = (limit: number) =>
      conditionsText([{ ...country, text }], { ...options(english), limit });

    expect([sentence(2), sentence(4)]).toStrictEqual([
      "country is a, b, or 3 more",
      "country is a, b, c, d, or e",
    ]);
  });
});
