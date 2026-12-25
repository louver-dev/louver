import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

import type { EditableCondition } from "../../flag-config/editable/condition.ts";
import type { Translator } from "../../texts/i18n.ts";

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

/** The condition with another operator. What the person wrote as its value stays. */
export const withOperator = (
  condition: AttributeCondition,
  picked: ReturnType<typeof operatorOf>
) =>
  Fn.pipe(
    choices,
    Arr.findFirst(({ value }) => value === picked),
    Option.match({
      onNone: () => condition,
      onSome: ({ negate, operator }) => ({ ...condition, negate, operator }),
    })
  );
