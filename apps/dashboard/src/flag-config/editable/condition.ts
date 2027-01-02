import { ConditionSchema } from "@louver/contracts/ruleset/condition";
import type { AttributeTest, Condition } from "@louver/core/ruleset/condition";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { readNumber, writeNumber } from "#dashboard/domain/written-number.ts";
import {
  readText,
  readTexts,
  readValues,
  writeTexts,
  writeValues,
} from "#dashboard/domain/written-values.ts";
import { isKind } from "#dashboard/flag-config/targets/targets.ts";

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

/** A condition about an attribute, while a person writes it. */
export type AttributeCondition = Extract<
  EditableCondition,
  { readonly type: "attribute" }
>;

const isCondition = Schema.is(ConditionSchema);

const writtenIn = (test: AttributeTest) =>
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
    Match.orElse(({ value }) => writeNumber(value))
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
      readNumber(text).pipe(
        Result.getSuccess,
        Option.map((value) => ({ operator: numberOperator, value }))
      )
    )
  );

const withTest = (condition: AttributeCondition) =>
  Option.map(testOf(condition), (test) => {
    const { attribute, kind, negate, type } = condition;

    return {
      attribute: readText(attribute),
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

  const { attribute, test, ...others } = condition;

  return {
    ...others,
    attribute: writeTexts([attribute]),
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

const firstGapIn = (condition: EditableCondition) => {
  if (condition.type === "segment") {
    return "segment" as const;
  }

  if (!isKind(condition.kind)) {
    return "kind" as const;
  }

  if (Str.isEmpty(readText(condition.attribute))) {
    return "attribute" as const;
  }

  return Result.getFailure(readNumber(condition.text)).pipe(
    Option.filter(
      () =>
        Str.isNonEmpty(Str.trim(condition.text)) &&
        Option.isNone(testOf(condition))
    ),
    Option.getOrElse(() => "value" as const)
  );
};

/** What a condition still needs, or nothing if it is finished. */
export const gapOf = (condition: EditableCondition) =>
  Option.isSome(finishCondition(condition))
    ? Option.none()
    : Option.some(firstGapIn(condition));
