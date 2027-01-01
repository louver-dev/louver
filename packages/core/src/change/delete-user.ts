import { isList } from "#core/check/plain.ts";
import { isSame } from "#core/is-same.ts";
import { mapValues } from "#core/map-values.ts";
import type { AttributeCondition, Condition } from "#core/ruleset/condition.ts";
import type { Scalar } from "#core/ruleset/context.ts";
import type { KeyList } from "#core/ruleset/segment.ts";
import type { SavedFlag, SavedFlags, SavedSegment } from "#core/saved/flags.ts";
import { isText } from "#core/scalar.ts";

import { checkOptions, failAt } from "./check-options.ts";
import type { Step } from "./step.ts";

/** Which kind `deleteUser` removes, and where else its key is. */
export interface DeleteUserOptions {
  /** The kind in the context. `user` if you leave it out. */
  readonly kind?: string;
  /** The attributes of this kind that also hold the user's own key, such as `userId`. */
  readonly attributes?: readonly string[];
}

export interface DeletedUser extends Required<DeleteUserOptions> {
  readonly key: string;
}

/** A place in the rules with the same text as the key of a deleted user. Only a person can say whether it means the user. */
export interface Lookalike {
  readonly what: "flag" | "segment";
  /** The key of the flag or the segment. */
  readonly key: string;
  /** The kind in the context, such as `user`. */
  readonly kind: string;
  readonly attribute: string;
}

interface RuleWith<Tested> {
  readonly conditions: readonly Tested[];
}

const isFilledText = (value: string) => isText(value) && value !== "";

/**
 * Reads which user an app wants to delete. It refuses a key and options that do not fit.
 *
 * @param key - The key of the user.
 * @param options - The kind and the attributes, if they are not the usual ones.
 * @returns The user for `deleteUser` and `lookalikes`.
 */
export const readDeletedUser = (
  key: string,
  options: DeleteUserOptions = {}
) => {
  const { attributes = [], kind = "user" } = checkOptions(options, [
    "kind",
    "attributes",
  ]);

  const names = isList(attributes) ? [...attributes] : undefined;

  if (!isFilledText(key)) {
    failAt("key", "has to be a text that is not empty");
  }

  if (!isFilledText(kind)) {
    failAt("kind", "has to be a text that is not empty");
  }

  if (names?.every((name) => isFilledText(name)) !== true) {
    return failAt("attributes", "has to be a list of texts that are not empty");
  }

  return { attributes: names, key, kind } satisfies DeletedUser;
};

const means = (value: Scalar, key: string) => String(value) === key;

const withoutKey = <List extends KeyList>(
  lists: readonly List[],
  { key, kind }: DeletedUser
) =>
  lists.flatMap((list) => {
    if (list.kind !== kind || !list.keys.includes(key)) {
      return [list];
    }

    const keys = list.keys.filter((other) => other !== key);

    return keys.length === 0 ? [] : [{ ...list, keys }];
  });

const withoutValue = (
  condition: AttributeCondition,
  { attributes, key, kind }: DeletedUser
) => {
  const { attribute, negate, test } = condition;
  const holdsKeys = attribute === "key" || attributes.includes(attribute);

  if (condition.kind !== kind || !holdsKeys || test.operator !== "in") {
    return condition;
  }

  const values = test.values.filter((value) => !means(value, key));

  if (values.length === test.values.length) {
    return condition;
  }

  if (values.length > 0) {
    return {
      ...condition,
      test: { operator: "in", values },
    } satisfies AttributeCondition;
  }

  return negate
    ? ({
        ...condition,
        negate: false,
        test: { operator: "exists" },
      } satisfies AttributeCondition)
    : undefined;
};

const withoutValues = <Tested extends Condition, Rule extends RuleWith<Tested>>(
  rules: readonly Rule[],
  clean: (condition: Tested) => Tested | undefined
) =>
  rules.flatMap((rule) => {
    const conditions = rule.conditions
      .map(clean)
      .filter((condition) => condition !== undefined);

    return conditions.length < rule.conditions.length
      ? []
      : [{ ...rule, conditions }];
  });

const cleanFlag = (flag: SavedFlag, user: DeletedUser) => ({
  ...flag,
  maintainer:
    user.kind === "user" && flag.maintainer === user.key ? "" : flag.maintainer,
  rules: withoutValues(flag.rules, (condition: Condition) =>
    condition.type === "segment" ? condition : withoutValue(condition, user)
  ),
  targets: withoutKey(flag.targets, user),
});

const cleanSegment = (segment: SavedSegment, user: DeletedUser) => ({
  ...segment,
  excluded: withoutKey(segment.excluded, user),
  included: withoutKey(segment.included, user),
  rules: withoutValues(segment.rules, (condition: AttributeCondition) =>
    withoutValue(condition, user)
  ),
});

/**
 * Takes a user out of the exceptions, the segments and the rules. Nobody else gets another value, as long as `attributes` only names attributes with the user's own key.
 *
 * A rule that only matches the user goes. Louver treats the ids of people and the keys of users as the same, so a flag that the user looks after has nobody then.
 */
export const deleteUser = (user: DeletedUser) =>
  ({
    needs: "admin",
    next: (saved) => ({
      ...saved,
      flags: mapValues(saved.flags, (flag) => cleanFlag(flag, user)),
      segments: mapValues(saved.segments, (segment) =>
        cleanSegment(segment, user)
      ),
    }),
  }) satisfies Step;

const isLookalike = (
  { attribute, kind, test }: AttributeCondition,
  user: Pick<DeletedUser, "key" | "kind">
) =>
  (attribute !== "key" || kind === user.kind) &&
  "values" in test &&
  test.values.some((value) => means(value, user.key));

const lookalikesIn = (
  what: Lookalike["what"],
  entries: Readonly<
    Record<string, { readonly rules: readonly RuleWith<Condition>[] }>
  >,
  user: Pick<DeletedUser, "key" | "kind">
) =>
  Object.entries(entries).flatMap(([key, { rules }]) => {
    const found: Lookalike[] = [];

    for (const condition of rules.flatMap(({ conditions }) => conditions)) {
      if (condition.type === "attribute" && isLookalike(condition, user)) {
        const { attribute, kind } = condition;
        const lookalike = { attribute, key, kind, what };

        if (!found.some((other) => isSame(other, lookalike))) {
          found.push(lookalike);
        }
      }
    }

    return found;
  });

/**
 * Finds the rules that may still mean a deleted user.
 *
 * @param saved - The flags without the user.
 * @param user - The deleted user.
 * @returns Each attribute once for each flag and segment.
 */
export const lookalikes = (
  saved: SavedFlags,
  user: Pick<DeletedUser, "key" | "kind">
) => [
  ...lookalikesIn("flag", saved.flags, user),
  ...lookalikesIn("segment", saved.segments, user),
];
