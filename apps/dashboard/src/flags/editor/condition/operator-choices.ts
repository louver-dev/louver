import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import { takesOperator } from "#dashboard/flag-config/attributes/known.ts";
import type { KnownAttribute } from "#dashboard/flag-config/attributes/known.ts";
import type { AttributeCondition } from "#dashboard/flag-config/editable/condition.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const operators = [
  "in",
  "contains",
  "startsWith",
  "endsWith",
  "greaterThanOrEqual",
  "greaterThan",
  "lessThanOrEqual",
  "lessThan",
  "exists",
] as const satisfies readonly AttributeCondition["operator"][];

const choices = Arr.flatMap(operators, (operator) =>
  Arr.map([false, true], (negate) => ({
    negate,
    operator,
    value: `${operator}.${negate ? "not" : "is"}` as const,
  }))
);

/** The value of the operator of a condition in the list of `operatorItems`. */
export const operatorOf = ({ negate, operator }: AttributeCondition) =>
  `${operator}.${negate ? "not" : "is"}` as const;

/** The operators with their words, each also in its negative form. If apps describe the attribute, only those that can fit it, and always the one that the condition has. */
export const operatorItems = (
  i18n: Translator,
  condition: AttributeCondition,
  known: Option.Option<KnownAttribute>
) =>
  Arr.flatMap(choices, ({ operator, value }) =>
    operator === condition.operator ||
    Option.isNone(known) ||
    takesOperator(known.value, operator)
      ? [{ label: i18n.text(`operator.${value}`), value }]
      : []
  );

/** Whether a condition with this operator takes several values. */
export const takesSeveral = (operator: AttributeCondition["operator"]) =>
  Arr.contains(["in", "contains", "startsWith", "endsWith"], operator);

const inOneLine = (text: string) =>
  Fn.pipe(
    Str.split(text, /[\n\r\t]/u),
    Arr.map((line) => Str.trim(line)),
    Arr.filter((line) => Str.isNonEmpty(line)),
    Arr.join(", ")
  );

/** The condition with another operator. What the person wrote as its value stays, in one line for an operator that takes one value. */
export const withOperator = (
  condition: AttributeCondition,
  picked: ReturnType<typeof operatorOf>
) =>
  Fn.pipe(
    choices,
    Arr.findFirst(({ value }) => value === picked),
    Option.match({
      onNone: () => condition,
      onSome: ({ negate, operator }) => ({
        ...condition,
        negate,
        operator,
        text: takesSeveral(operator)
          ? condition.text
          : inOneLine(condition.text),
      }),
    })
  );
