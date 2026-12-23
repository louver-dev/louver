import type { Json } from "#core/flag.ts";

/** A flag as code reads it. Every SDK takes the same definition, so an app defines a flag once. */
export interface FlagDefinition<Value> {
  readonly key: string;
  /** What the app gets without a connection, for an unknown flag, and for a value that `parse` rejects. */
  readonly default: Value;
  readonly parse: (value: Json) => Value | undefined;
}

/** What tests give instead of a connection. A flag is found by its definition, so its value keeps the type. */
export const fixedValue = <Value>(
  values: readonly (readonly [FlagDefinition<unknown>, unknown])[],
  flag: FlagDefinition<Value>
) => {
  const found = values.find(
    (entry): entry is readonly [FlagDefinition<Value>, Value] =>
      entry[0] === flag
  );

  return found === undefined ? flag.default : found[1];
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
