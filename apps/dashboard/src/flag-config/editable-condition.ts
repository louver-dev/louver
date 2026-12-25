import { ConditionSchema } from "@louver/contracts/ruleset/condition";
import type { Condition, Test } from "@louver/core/ruleset/condition";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { isKind } from "./targets.ts";
import {
  readNumber,
  readTexts,
  readValues,
  writeTexts,
  writeValues,
} from "./written-values.ts";

/** A condition with its values as a person writes them, so it can also be unfinished. */
export const EditableConditionSchema = Schema.Union([
  Schema.Struct({
    attribute: Schema.String,
    kind: Schema.String,
    negate: Schema.Boolean,
    operator: Schema.Literals([
      "in",
      "contains",
      "startsWith",
      "endsWith",
      "greaterThan",
      "greaterThanOrEqual",
      "lessThan",
      "lessThanOrEqual",
      "exists",
    ]),
    text: Schema.String,
    type: Schema.Literal("attribute"),
  }),
  Schema.Struct({
    negate: Schema.Boolean,
    segment: Schema.String,
    type: Schema.Literal("segment"),
  }),
]);

export type EditableCondition = typeof EditableConditionSchema.Type;

type AttributeCondition = Extract<
  EditableCondition,
  { readonly type: "attribute" }
>;

/** What a condition still needs before anybody can save it. */
export type Gap = "attribute" | "kind" | "number" | "segment" | "value";

const isCondition = Schema.is(ConditionSchema);

const writtenIn = (test: Test) =>
  Match.value(test).pipe(
    Match.discriminators("operator")({
      exists: () => "",
      in: ({ values }) => writeValues(values),
    }),
    Match.discriminator("operator")(
      "contains",
      "endsWith",
      "startsWith",
      ({ values }) => writeTexts(values)
    ),
    Match.orElse(({ value }) => `${value}`)
  );

const testOf = ({ operator, text }: AttributeCondition) =>
  Match.value(operator).pipe(
    Match.when("exists", (exists) => Option.some({ operator: exists })),
    Match.when("in", (oneOf) =>
      Option.some({ operator: oneOf, values: readValues(text) })
    ),
    Match.whenOr("contains", "endsWith", "startsWith", (textOperator) =>
      Option.some({ operator: textOperator, values: readTexts(text) })
    ),
    Match.orElse((numberOperator) =>
      Option.map(readNumber(text), (value) => ({
        operator: numberOperator,
        value,
      }))
    )
  );

const withTest = (condition: AttributeCondition) =>
  Option.map(testOf(condition), (test) => {
    const { attribute, kind, negate, type } = condition;
    const trimmed = Str.trim(attribute);

    return {
      attribute: Str.isEmpty(trimmed) ? attribute : trimmed,
      kind,
      negate,
      test,
      type,
    } satisfies Condition;
  });

/** Opens a saved condition for changes. */
export const editCondition = (condition: Condition) => {
  if (condition.type === "segment") {
    return condition;
  }

  const { test, ...attribute } = condition;

  return {
    ...attribute,
    operator: test.operator,
    text: writtenIn(test),
  } satisfies EditableCondition;
};

/** The condition to save, or nothing while it is unfinished. */
export const finishCondition = (condition: EditableCondition) =>
  Option.filter(
    condition.type === "segment"
      ? Option.some<Condition>(condition)
      : withTest(condition),
    isCondition
  );

/** What a condition still needs, or nothing if it is finished. */
export const gapOf = (condition: EditableCondition) => {
  if (Option.isSome(finishCondition(condition))) {
    return Option.none();
  }

  if (condition.type === "segment") {
    return Option.some<Gap>("segment");
  }

  if (!isKind(condition.kind)) {
    return Option.some<Gap>("kind");
  }

  if (Str.isEmpty(condition.attribute)) {
    return Option.some<Gap>("attribute");
  }

  return Option.some<Gap>(
    Str.isEmpty(Str.trim(condition.text)) || Option.isSome(testOf(condition))
      ? "value"
      : "number"
  );
};
