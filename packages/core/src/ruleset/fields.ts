import { isJson } from "#core/check/json.ts";
import {
  formBy,
  isFilledText,
  isKey,
  list,
  object,
} from "#core/check/structures.ts";
import {
  isFiniteNumber,
  isNatural,
  isScalar,
  isTrueOrFalse,
  oneOf,
} from "#core/check/values.ts";

import type {
  AttributeCondition,
  AttributeTest,
  Condition,
  NumberOperator,
  SegmentCondition,
  TextOperator,
} from "./condition.ts";
import type { Rule, Target, Variant } from "./flag.ts";
import type { KeyList, Segment } from "./segment.ts";
import type { Serve } from "./serve.ts";

const isServe = formBy<Serve>("type", {
  rollout: object<Extract<Serve, { readonly type: "rollout" }>>({
    kind: isKey,
    split: list(object({ variant: isKey, weight: isNatural })),
    type: oneOf("rollout"),
  }),
  variant: object<Extract<Serve, { readonly type: "variant" }>>({
    type: oneOf("variant"),
    variant: isKey,
  }),
});

type TestWith<Operator> = Extract<
  AttributeTest,
  { readonly operator: Operator }
>;

const textTest = (operator: TextOperator) =>
  object<TestWith<TextOperator>>({
    operator: oneOf(operator),
    values: list(isFilledText, 1),
  });

const numberTest = (operator: NumberOperator) =>
  object<TestWith<NumberOperator>>({
    operator: oneOf(operator),
    value: isFiniteNumber,
  });

const isTest = formBy<AttributeTest>("operator", {
  contains: textTest("contains"),
  endsWith: textTest("endsWith"),
  exists: object<TestWith<"exists">>({ operator: oneOf("exists") }),
  greaterThan: numberTest("greaterThan"),
  greaterThanOrEqual: numberTest("greaterThanOrEqual"),
  in: object<TestWith<"in">>({
    operator: oneOf("in"),
    values: list(isScalar, 1),
  }),
  lessThan: numberTest("lessThan"),
  lessThanOrEqual: numberTest("lessThanOrEqual"),
  startsWith: textTest("startsWith"),
});

const isAttributeCondition = object<AttributeCondition>({
  test: isTest,
  attribute: isFilledText,
  kind: isKey,
  negate: isTrueOrFalse,
  type: oneOf("attribute"),
});

const isCondition = formBy<Condition>("type", {
  attribute: isAttributeCondition,
  segment: object<SegmentCondition>({
    negate: isTrueOrFalse,
    segment: isKey,
    type: oneOf("segment"),
  }),
});

const keyList = { keys: list(isFilledText), kind: isKey };

/** The checks for what an SDK needs of a flag. */
export const flagFields = {
  clientSide: isTrueOrFalse,
  fallthrough: isServe,
  offVariant: isKey,
  on: isTrueOrFalse,
  rules: list(
    object<Rule>({
      conditions: list(isCondition),
      id: isFilledText,
      serve: isServe,
    })
  ),
  salt: isFilledText,
  targets: list(object<Target>({ ...keyList, variant: isKey })),
  variants: list(object<Variant>({ id: isKey, value: isJson }), 1),
};

/** The checks for what an SDK needs of a segment. */
export const segmentFields = {
  excluded: list(object<KeyList>(keyList)),
  included: list(object<KeyList>(keyList)),
  rules: list(
    object<Segment["rules"][number]>({ conditions: list(isAttributeCondition) })
  ),
};
