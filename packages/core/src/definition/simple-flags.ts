import type { Json } from "#core/json.ts";
import type { Scalar } from "#core/ruleset/context.ts";
import { isBoolean, isNumber, isText } from "#core/scalar.ts";

import type { FlagDefinition } from "./definition.ts";

const flagOf =
  <Value extends Json>(isValue: (value: Json) => value is Value) =>
  (key: string, options: { readonly default: Value }) =>
    ({
      ...options,
      key,
      parse: (value: Json) => (isValue(value) ? value : undefined),
    }) satisfies FlagDefinition<Value>;

const booleanFlag = flagOf(isBoolean);

/**
 * Defines a flag that is on or off.
 *
 * @param key - The key of the flag in Louver.
 * @param options - The app gets `default` until Louver loads the flag. It is `false` if you leave it out.
 * @returns The flag, for `get` and the other functions of Louver.
 */
export const boolean = (
  key: string,
  options: { readonly default?: boolean } = {}
) => booleanFlag(key, { default: options.default ?? false });

/**
 * Defines a flag with a number.
 *
 * @param key - The key of the flag in Louver.
 * @param options - The app gets `default` until Louver loads the flag, and for a value that is not a number.
 * @returns The flag, for `get` and the other functions of Louver.
 */
export const number = flagOf(isNumber);

/**
 * Defines a flag with a text.
 *
 * @param key - The key of the flag in Louver.
 * @param options - The app gets `default` until Louver loads the flag, and for a value that is not a text.
 * @returns The flag, for `get` and the other functions of Louver.
 */
export const string = flagOf(isText);

/**
 * Defines a flag that accepts only the values in its list.
 *
 * @param key - The key of the flag in Louver.
 * @param options - The app gets `default` until Louver loads the flag, and for a value that is not in `values`.
 * @returns The flag, for `get` and the other functions of Louver.
 */
export const oneOf = <const Value extends Scalar>(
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
