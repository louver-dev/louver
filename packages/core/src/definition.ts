import type { Json } from "./ruleset/flag.ts";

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

/** Flags with a boolean, string, or number value. */
export const simpleFlags = {
  boolean: (key: string, options: { readonly default: boolean }) =>
    ({
      ...options,
      key,
      parse: (value) => (typeof value === "boolean" ? value : undefined),
    }) satisfies FlagDefinition<boolean>,
  number: (key: string, options: { readonly default: number }) =>
    ({
      ...options,
      key,
      parse: (value) => (typeof value === "number" ? value : undefined),
    }) satisfies FlagDefinition<number>,
  string: (key: string, options: { readonly default: string }) =>
    ({
      ...options,
      key,
      parse: (value) => (typeof value === "string" ? value : undefined),
    }) satisfies FlagDefinition<string>,
};
