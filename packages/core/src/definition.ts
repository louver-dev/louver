import type { Json } from "#core/flag.ts";

/** A flag as code reads it. Every SDK takes the same definition, so an app defines a flag once. */
export interface FlagDefinition<Value> {
  readonly key: string;
  /** What the app gets without a connection, for an unknown flag, and for a value that `parse` rejects. */
  readonly default: Value;
  readonly parse: (value: Json) => Value | undefined;
}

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
