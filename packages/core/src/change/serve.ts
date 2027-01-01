import { isList, isObject } from "#core/check/plain.ts";
import type { FlagDefinition } from "#core/definition.ts";
import { isSame } from "#core/is-same.ts";
import type { AttributeCondition, Condition } from "#core/ruleset/condition.ts";
import type { Scalar } from "#core/ruleset/context.ts";
import type { Rule } from "#core/ruleset/flag.ts";
import type { Serve } from "#core/ruleset/serve.ts";
import { wholeWeight } from "#core/ruleset/serve.ts";
import type { SavedFlag } from "#core/saved/flags.ts";
import { isBoolean, isNumber } from "#core/scalar.ts";

import { assertJson } from "./assert-json.ts";
import { changeFlag, otherValue, withValue } from "./flag-steps.ts";
import { InvalidChangeError } from "./invalid-change-error.ts";
import { RulesWouldBeLostError } from "./rules-would-be-lost-error.ts";

/** Attributes of a user, such as `{ plan: "pro" }`. All of them have to match. With a list of values for one attribute, one of them is enough. */
export type Where = Readonly<Record<string, Scalar | readonly Scalar[]>>;

/**
 * Who gets the value. Each call says it completely and replaces the call before it: `{ percent: 20 }` after `{ where: { plan: "pro" } }` means 20 percent of all users.
 *
 * @typeParam Group - The attributes that `where` accepts.
 */
export interface ServeOptions<Group = Where> {
  /** Only users with these attributes. In a list, one entry has to match: `[{ plan: "pro" }, { groups: "beta" }]`. An attribute that is `undefined` is an error, so leave it out. */
  readonly where?: Group | readonly Group[];
  /** The part of the users who get the value, from 0 to 100. With `where`, it is the part of this group. If you raise it, the users who have the value keep it. Defaults to 100, or to 0 if you set only `users`. */
  readonly percent?: number;
  /** The keys of users who always get the value. */
  readonly users?: readonly string[];
  /** Also deletes rules that only `changeFlag` can make, and rules and exceptions for another value. Without it, the call fails with a `RulesWouldBeLostError`. Exceptions for the same value always go, because `users` says who has one. */
  readonly replace?: boolean;
}

const wholePercent = 100;
const optionNames = new Set(["percent", "replace", "users", "where"]);
const shortRuleId = /^where-[1-9]\d*$/u;

const fail = (at: string, problem: string) => {
  throw new InvalidChangeError([{ at, problem }]);
};

const weightOf = (percent: number) => {
  if (!(isNumber(percent) && percent >= 0 && percent <= wholePercent)) {
    return fail("percent", "is not a number from 0 to 100");
  }

  const weight = Math.round((percent * wholeWeight) / wholePercent);

  const isRounded = weight === 0 || weight === wholeWeight;

  return isRounded && percent !== 0 && percent !== wholePercent
    ? fail("percent", "is too close to 0 or 100. The smallest part is 0.001")
    : weight;
};

const conditionFor = (attribute: string, values: readonly Scalar[]) =>
  ({
    attribute,
    kind: "user",
    negate: false,
    test: { operator: "in", values },
    type: "attribute",
  }) satisfies Rule["conditions"][number];

const conditionsOf: (group: Where, at: string) => Rule["conditions"] = (
  group,
  at
) => {
  if (!isObject(group)) {
    return fail(at, "is not an object with attributes");
  }

  const entries = Object.entries(group);

  if (entries.length === 0) {
    return fail(at, "has no attribute, so it matches everybody");
  }

  return entries.map(([attribute, value]) => {
    const values = isList(value) ? value : [value];

    if (attribute === "key") {
      return fail(at, "has the key of a user. Use `users` for single users");
    }

    if (values.length === 0) {
      return fail(at, "has an empty list, so it matches nobody");
    }

    return conditionFor(attribute, values);
  });
};

const rulesFor = (groups: readonly Where[], serve: Serve): SavedFlag["rules"] =>
  groups.length === 0
    ? fail("where", "is an empty list, so it matches nobody")
    : groups.map((group, index) => ({
        conditions: conditionsOf(group, `where[${index}]`),
        id: `where-${index + 1}`,
        serve,
      }));

const everyone = (variant: string) =>
  ({ type: "variant", variant }) satisfies Serve;

const shareOf = (weight: number, served: string, other: string) =>
  weight === wholeWeight || served === other
    ? everyone(served)
    : ({
        kind: "user",
        split: [
          { variant: served, weight },
          { variant: other, weight: wholeWeight - weight },
        ],
        type: "rollout",
      } satisfies Serve);

const isFromWhere = (condition: Condition): condition is AttributeCondition =>
  condition.type === "attribute" &&
  condition.test.operator === "in" &&
  condition.attribute !== "key" &&
  isSame<unknown>(
    condition,
    conditionFor(condition.attribute, condition.test.values)
  );

const isGroup = ({ conditions }: Rule) => {
  const attributes = conditions.flatMap((condition) =>
    isFromWhere(condition) ? [condition.attribute] : []
  );

  return (
    attributes.length === conditions.length &&
    new Set(attributes).size === conditions.length &&
    conditions.length > 0
  );
};

const firstShare = (serve: Serve) =>
  serve.type === "variant" ? { ...serve, weight: wholeWeight } : serve.split[0];

const hasOnlyServed = (
  { fallthrough, offVariant, rules, targets }: SavedFlag,
  served: string
) => {
  const isShare = (serve: Serve) => {
    const first = firstShare(serve);

    return (
      first !== undefined &&
      isSame<Serve>(serve, shareOf(first.weight, first.variant, offVariant))
    );
  };

  const servesIt = (serve: Serve) =>
    isShare(serve) && firstShare(serve)?.variant === served;

  const isForOthers = isSame<Serve>(fallthrough, everyone(offVariant));

  return (
    (rules.length === 0 ? isShare(fallthrough) : isForOthers) &&
    rules.every(
      (rule) =>
        shortRuleId.test(rule.id) &&
        isGroup(rule) &&
        isSame(rule.serve, rules[0]?.serve) &&
        servesIt(rule.serve)
    ) &&
    targets.every(({ kind, variant }) => kind === "user" && variant === served)
  );
};

const servedValue = <Value>(flag: FlagDefinition<Value>, value: Value) => {
  const raw: Value = value;

  assertJson(raw, "value");

  const parsed = flag.parse(raw);

  return parsed !== undefined && isSame<unknown>(parsed, raw)
    ? raw
    : fail("value", "is not a value that the flag accepts");
};

const valueForOthers = <Value>(flag: FlagDefinition<Value>, value: Value) => {
  const other = otherValue(flag, value);

  return value === true && other === false && flag.parse(false) !== false
    ? fail(
        "value",
        "is true, so everyone else gets false, but the flag does not accept false"
      )
    : other;
};

const readOptions = (options: ServeOptions) => {
  if (!isObject(options)) {
    return fail("options", "is not a plain object");
  }

  for (const [name, option] of Object.entries(options)) {
    if (!optionNames.has(name)) {
      fail("options", `has "${name}". Use where, percent, users or replace`);
    }

    if (option === undefined) {
      fail(name, "is undefined. Leave it out if you do not need it");
    }
  }

  const { replace = false, users = [], where } = options;

  if (!isList(users)) {
    fail("users", "is not a list");
  }

  if (!isBoolean(replace)) {
    fail("replace", "is not true or false");
  }

  const isOnlyForSome = options.users !== undefined && where === undefined;
  const { percent = isOnlyForSome ? 0 : wholePercent } = options;

  return { replace, users, where, weight: weightOf(percent) };
};

/**
 * Turns a flag on and serves a value. Everyone else gets the default value of the flag, or `false` if the value is `true`.
 *
 * @param flag - The flag in the code of the app.
 * @param served - The value, who gets it, and a random text for a new flag.
 * @returns The step.
 */
export const serve = <Value>(
  flag: FlagDefinition<Value>,
  {
    options,
    salt,
    value,
  }: {
    readonly options: ServeOptions;
    readonly salt: string;
    readonly value: Value;
  }
) =>
  changeFlag(flag, salt, (before) => {
    const { replace, users, weight, where } = readOptions(options);
    const toServe = servedValue(flag, value);
    const off = withValue(before, valueForOthers(flag, value));
    const on = withValue(off.flag, toServe);

    if (!replace && !hasOnlyServed(before, on.id)) {
      throw new RulesWouldBeLostError(flag.key);
    }

    const served = shareOf(weight, on.id, off.id);

    const keys = [...new Set(users)];

    return {
      ...on.flag,
      fallthrough: where === undefined ? served : everyone(off.id),
      offVariant: off.id,
      on: true,
      rules: where === undefined ? [] : rulesFor([where].flat(), served),
      targets:
        keys.length === 0 ? [] : [{ keys, kind: "user", variant: on.id }],
    };
  });
