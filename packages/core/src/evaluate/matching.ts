import { own } from "#core/own.ts";
import type {
  AttributeCondition,
  Condition,
  NumberOperator,
  Test,
  TextOperator,
} from "#core/ruleset/condition.ts";
import type { EvaluationContext, Scalar } from "#core/ruleset/context.ts";
import type { Ruleset } from "#core/ruleset/ruleset.ts";
import type { KeyList, Segment } from "#core/ruleset/segment.ts";
import { isNumber, isText } from "#core/scalar.ts";

import { includes } from "./includes.ts";

type ValueTest = Exclude<Test, { readonly operator: "exists" }>;

type TextTest = Extract<Test, { readonly operator: TextOperator }>;

const textTests = {
  contains: (text, part) => text.includes(part),
  endsWith: (text, part) => text.endsWith(part),
  startsWith: (text, part) => text.startsWith(part),
} satisfies Record<TextOperator, (text: string, part: string) => boolean>;

const numberTests = {
  greaterThan: (left, right) => left > right,
  greaterThanOrEqual: (left, right) => left >= right,
  lessThan: (left, right) => left < right,
  lessThanOrEqual: (left, right) => left <= right,
} satisfies Record<NumberOperator, (left: number, right: number) => boolean>;

const isTextTest = (test: ValueTest): test is TextTest =>
  Object.hasOwn(textTests, test.operator);

const passes = (test: ValueTest, element: Scalar) => {
  if (test.operator === "in") {
    return includes(test.values, element);
  }

  if (isTextTest(test)) {
    return isText(element)
      ? test.values.some((part) => textTests[test.operator](element, part))
      : undefined;
  }

  return isNumber(element)
    ? numberTests[test.operator](element, test.value)
    : undefined;
};

const matchesAttribute = (
  { attribute, kind, negate, test }: AttributeCondition,
  context: EvaluationContext
) => {
  const value = own(own(context, kind) ?? {}, attribute);

  if (test.operator === "exists") {
    return (value !== undefined) !== negate;
  }

  if (value === undefined) {
    return false;
  }

  const elements = [value].flat();

  const results = elements
    .map((element) => passes(test, element))
    .filter((result) => result !== undefined);

  const isReadable = elements.length === 0 || results.length > 0;

  return isReadable && results.includes(true) !== negate;
};

export const listsContext = (
  { keys, kind }: KeyList,
  context: EvaluationContext
) => {
  const entry = own(context, kind);

  return entry !== undefined && includes(keys, entry.key);
};

const isMember = (segment: Segment, context: EvaluationContext) => {
  if (segment.excluded.some((list) => listsContext(list, context))) {
    return false;
  }

  return (
    segment.included.some((list) => listsContext(list, context)) ||
    segment.rules.some(({ conditions }) =>
      conditions.every((condition) => matchesAttribute(condition, context))
    )
  );
};

export const matchesCondition = (
  condition: Condition,
  segments: Ruleset["segments"],
  context: EvaluationContext
) => {
  if (condition.type === "attribute") {
    return matchesAttribute(condition, context);
  }

  const segment = own(segments, condition.segment);

  return (
    segment !== undefined && isMember(segment, context) !== condition.negate
  );
};
