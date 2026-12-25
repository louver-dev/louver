import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import { readTexts, readValues, writeValue } from "../domain/written-values.ts";
import type { EditableCondition } from "../flag-config/editable/condition.ts";
import { hasOnlyFallthrough } from "../flag-config/rows.ts";
import type { ListedRows } from "../flag-config/rows.ts";
import type { Translator } from "../texts/i18n.ts";

const missing = "…";
const orMissing = (text: string) => (Str.isEmpty(text) ? missing : text);

const partsOf = (
  condition: EditableCondition,
  { i18n, segmentName }: ConditionWordsOptions
) => {
  if (condition.type === "segment") {
    return {
      operator: "in" as const,
      subject: i18n.text("condition.segment"),
      values: [segmentName(condition.segment)],
    };
  }

  const { attribute, kind, operator, text } = condition;

  const values = Match.value(operator).pipe(
    Match.when("exists", () => Arr.empty<string>()),
    Match.when("in", () =>
      Arr.map(readValues(text), (value) => writeValue(value))
    ),
    Match.whenOr("contains", "endsWith", "startsWith", () => readTexts(text)),
    Match.orElse(() => [Str.trim(text)])
  );

  return {
    operator,
    values,
    subject: kind === "user" ? attribute : `${kind}.${attribute}`,
  };
};

const shorten = (
  values: readonly string[],
  { i18n, limit = Infinity }: ConditionWordsOptions
) =>
  values.length > limit + 1
    ? [
        ...Arr.take(values, limit),
        i18n.text("condition.more", { count: values.length - limit }),
      ]
    : values;

export interface ConditionWordsOptions {
  readonly i18n: Translator;
  /** How many values to name before "or 5 more". Without it, the sentence names all. */
  readonly limit?: number;
  readonly segmentName: (key: string) => string;
}

/**
 * A condition in words. In every language they form the sentence "subject operator value", such as
 * "country is DE or AT". An unfinished condition has "…" for what it misses. Whether something is
 * known needs no value, so then `value` is missing.
 */
export const conditionWords = (
  condition: EditableCondition,
  options: ConditionWordsOptions
) => {
  const { i18n } = options;
  const { operator, subject, values } = partsOf(condition, options);

  return {
    operator: i18n.text(
      `operator.${operator}.${condition.negate ? "not" : "is"}`
    ),
    subject: orMissing(Str.trim(subject)),
    value:
      operator === "exists"
        ? Option.none()
        : Option.some(orMissing(i18n.either(shorten(values, options)))),
  };
};

/** All conditions of a rule as one plain sentence. */
export const conditionsText = (
  conditions: readonly EditableCondition[],
  options: ConditionWordsOptions
) =>
  Arr.join(
    Arr.map(conditions, (condition) => {
      const { operator, subject, value } = conditionWords(condition, options);

      return Arr.join([subject, operator, ...Option.toArray(value)], " ");
    }),
    ` ${options.i18n.text("condition.and")} `
  );

/** The words for the people that no rule fits. */
export const everybodyText = (i18n: Translator, config: ListedRows) =>
  i18n.text(
    hasOnlyFallthrough(config) ? "rules.everyone" : "rules.everyoneElse"
  );
