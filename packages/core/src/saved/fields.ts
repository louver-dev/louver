import type { Check } from "#core/check/check.ts";
import { refuse } from "#core/check/check.ts";
import { isJson } from "#core/check/json.ts";
import { byKey, formBy, isKey, list, object } from "#core/check/structures.ts";
import {
  isFiniteNumber,
  isNatural,
  isScalar,
  isTrueOrFalse,
  oneOf,
  text,
} from "#core/check/values.ts";
import type {
  AttributeCondition,
  Condition,
  NumberOperator,
  SegmentCondition,
  Test,
  TextOperator,
} from "#core/ruleset/condition.ts";
import type { Rule, Target, Variant } from "#core/ruleset/flag.ts";
import type { KeyList, Segment } from "#core/ruleset/segment.ts";
import type { Serve } from "#core/ruleset/serve.ts";

import type {
  SavedFlag,
  SavedFlags,
  SavedSdkKey,
  SavedSegment,
} from "./flags.ts";

const isAnyText = text("a text", () => true);

const isFilledText = text(
  "a text of at least 1 character",
  (value) => value !== ""
);

const isTag = text(
  "a text without spaces at the start or the end",
  (value) => value !== "" && value.trim() === value
);

const isSha256 = text("a SHA-256 hash", (value) =>
  /^[\da-f]{64}$/u.test(value)
);

const isDate = text("a date in the form of `toISOString()`", (value) => {
  const time = Date.parse(value);

  return !Number.isNaN(time) && new Date(time).toISOString() === value;
});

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

type TestWith<Operator> = Extract<Test, { readonly operator: Operator }>;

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

const isTest = formBy<Test>("operator", {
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

const isSavedFlag = object<SavedFlag>({
  clientSide: isTrueOrFalse,
  description: isAnyText,
  fallthrough: isServe,
  maintainer: isAnyText,
  name: isFilledText,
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
  tags: list(isTag),
  targets: list(object<Target>({ ...keyList, variant: isKey })),
  variants: list(object<Variant>({ id: isKey, value: isJson }), 1),
});

const isSavedSegment = object<SavedSegment>({
  description: isAnyText,
  excluded: list(object<KeyList>(keyList)),
  included: list(object<KeyList>(keyList)),
  name: isFilledText,
  rules: list(
    object<Segment["rules"][number]>({ conditions: list(isAttributeCondition) })
  ),
});

const shownCharacters = 4;

const isSavedSdkKey = object<SavedSdkKey>({
  createdAt: isDate,
  hash: isSha256,
  kind: oneOf("client", "server"),
  lastCharacters: text(
    `a text of ${shownCharacters} characters`,
    (value) => value.length === shownCharacters
  ),
  name: isFilledText,
});

const isFormat1: Check<1> = (value, place): value is 1 =>
  value === 1 || refuse(place, "is not 1");

/** Checks each part alone. `findBrokenRules` checks what one part says about another one. */
export const hasSavedFields = object<SavedFlags>({
  format: isFormat1,
  flags: byKey(isSavedFlag),
  sdkKeys: byKey(isSavedSdkKey),
  segments: byKey(isSavedSegment),
  version: isNatural,
});
