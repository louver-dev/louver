import type { AttributeCondition, Condition } from "./condition.ts";
import type { Scalar } from "./context.ts";
import type { FlagConfig } from "./flag.ts";
import type { KeyList, Segment } from "./segment.ts";

/** A key that has to go. */
export interface UnwantedKey {
  readonly key: string;
  /** The kind in the context, such as `user`. */
  readonly kind: string;
  /** Decides whether the values of a condition are keys of this kind. */
  readonly isMeant: (condition: AttributeCondition) => boolean;
}

interface RuleWith<Tested> {
  readonly conditions: readonly Tested[];
}

/** Compares a value in a rule with a key. A number in a rule can also be a key. */
export const isKey = (value: Scalar, key: string) => String(value) === key;

const listsWithout = <List extends KeyList>(
  lists: readonly List[],
  { key, kind }: UnwantedKey
) =>
  lists.flatMap((list) => {
    if (list.kind !== kind || !list.keys.includes(key)) {
      return [list];
    }

    const keys = list.keys.filter((other) => other !== key);

    return keys.length === 0 ? [] : [{ ...list, keys }];
  });

const testWithout = <Tested extends { readonly values: readonly Scalar[] }>(
  test: Tested,
  key: string
) => ({ ...test, values: test.values.filter((value) => !isKey(value, key)) });

const conditionWithout = (
  condition: AttributeCondition,
  { isMeant, key }: UnwantedKey
) => {
  const { negate, test } = condition;

  if (!("values" in test) || !isMeant(condition)) {
    return condition;
  }

  const left = testWithout(test, key);

  if (left.values.length === test.values.length) {
    return condition;
  }

  if (left.values.length > 0) {
    return { ...condition, test: left } satisfies AttributeCondition;
  }

  return negate
    ? ({
        ...condition,
        negate: false,
        test: { operator: "exists" },
      } satisfies AttributeCondition)
    : undefined;
};

const rulesWithout = <Tested extends Condition, Rule extends RuleWith<Tested>>(
  rules: readonly Rule[],
  clean: (condition: Tested) => Tested | undefined
) =>
  rules.flatMap((rule) => {
    const conditions = rule.conditions
      .map(clean)
      .filter((condition) => condition !== undefined);

    if (conditions.length < rule.conditions.length) {
      return [];
    }

    return conditions.every(
      (condition, index) => condition === rule.conditions[index]
    )
      ? [rule]
      : [{ ...rule, conditions }];
  });

/**
 * Takes a key out of the exceptions and the rules of a flag. A list or a rule without the key stays the same object.
 *
 * A rule goes if it only matched this key. "Is not" with only this key becomes "has the attribute". So nobody else gets another value, as long as `isMeant` only accepts conditions that ask for this one person, with the operator `in`. An attribute such as `managerId` can match others. A condition about a part of a text, such as `contains`, also matched others, and they can get another value.
 */
export const flagWithoutKey = <
  Config extends Pick<FlagConfig, "rules" | "targets">,
>(
  config: Config,
  unwanted: UnwantedKey
) => ({
  ...config,
  rules: rulesWithout(config.rules, (condition: Condition) =>
    condition.type === "segment"
      ? condition
      : conditionWithout(condition, unwanted)
  ),
  targets: listsWithout(config.targets, unwanted),
});

/** Takes a key out of the lists and the rules of a segment, in the same way as `flagWithoutKey`. */
export const segmentWithoutKey = <Config extends Segment>(
  segment: Config,
  unwanted: UnwantedKey
) => ({
  ...segment,
  excluded: listsWithout(segment.excluded, unwanted),
  included: listsWithout(segment.included, unwanted),
  rules: rulesWithout(segment.rules, (condition: AttributeCondition) =>
    conditionWithout(condition, unwanted)
  ),
});
