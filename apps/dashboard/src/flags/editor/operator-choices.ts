import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** A condition about an attribute, while a person writes it. */
export type AttributeCondition = Extract<
  EditableCondition,
  { readonly type: "attribute" }
>;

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

/** All operators with their words, each also in its negative form. */
export const operatorItems = (i18n: Translator) =>
  Arr.map(choices, ({ value }) => ({
    label: i18n.text(`operator.${value}`),
    value,
  }));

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
