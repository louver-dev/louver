import type { Json } from "#core/flag.ts";

/** A flag as code reads it. Every SDK takes the same definition, so an app defines a flag once. */
export interface FlagDefinition<Value> {
  readonly key: string;
  /** What the app gets without a connection, for an unknown flag, and for a value that `parse` rejects. */
  readonly default: Value;
  readonly parse: (value: Json) => Value | undefined;
}

/** The entries that tests give. The flag alone sets the type of its value. */
export type FixedValues<Values extends readonly unknown[]> = {
  readonly [Index in keyof Values]: readonly [
    FlagDefinition<Values[Index]>,
    NoInfer<Values[Index]>,
  ];
};

/** What tests give instead of a connection. A flag is found by its definition, so its value keeps the type. The last entry of a flag wins. */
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

/** Flags whose default already tells which values fit. */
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
