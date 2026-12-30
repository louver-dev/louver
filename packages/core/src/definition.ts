import type { Scalar } from "#core/ruleset/context.ts";
import type { Json } from "#core/ruleset/flag.ts";

import { isBoolean, isNumber, isText } from "./scalar.ts";

/** The definition of a flag in your code: its key, its default value, and how to parse a value. */
export interface FlagDefinition<Value> {
  readonly key: string;
  /** The value of the flag if there is no connection, the flag does not exist, or `parse` returns `undefined`. */
  readonly default: Value;
  readonly parse: (value: Json) => Value | undefined;
}

/** Pairs of a flag and its value for a test. */
export type FixedValues<Values extends readonly unknown[]> = {
  readonly [Index in keyof Values]: readonly [
    FlagDefinition<Values[Index]>,
    NoInfer<Values[Index]>,
  ];
};

/** Returns the value of a flag from a list of pairs, or its default value. If a flag is in the list more than once, the last pair applies. */
export const fixedValue = <Value>(
  values: readonly (readonly [FlagDefinition<unknown>, unknown])[],
  flag: FlagDefinition<Value>
) => {
  const isOfFlag = (
    entry: readonly [FlagDefinition<unknown>, unknown]
  ): entry is readonly [FlagDefinition<Value>, Value] => entry[0] === flag;

  let value = flag.default;

  for (const entry of values) {
    if (isOfFlag(entry)) {
      [, value] = entry;
    }
  }

  return value;
};

const flagOf =
  <Value extends Json>(isValue: (value: Json) => value is Value) =>
  (key: string, options: { readonly default: Value }) =>
    ({
      ...options,
      key,
      parse: (value: Json) => (isValue(value) ? value : undefined),
    }) satisfies FlagDefinition<Value>;

const oneOf = <const Value extends Scalar>(
  key: string,
  {
    values,
    ...options
  }: { readonly default: NoInfer<Value>; readonly values: readonly Value[] }
) =>
  ({
    ...options,
    key,
    parse: (value: Json) => values.find((allowed) => allowed === value),
  }) satisfies FlagDefinition<Value>;

const booleanFlag = flagOf(isBoolean);

/** Flags that need no schema. A boolean flag has the default value `false`. `oneOf` accepts only the values in its list. */
export const simpleFlags = {
  boolean: (key: string, options: { readonly default?: boolean } = {}) =>
    booleanFlag(key, { default: options.default ?? false }),
  number: flagOf(isNumber),
  string: flagOf(isText),
  oneOf,
};
