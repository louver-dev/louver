import type { FlagDefinition } from "@louver/core/definition";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export type { FlagDefinition } from "@louver/core/definition";

export { boolean, number, oneOf, string } from "@louver/core/simple-flags";

/**
 * Defines a flag with a schema.
 *
 * @param key - The key of the flag in Louver.
 * @param options - The app gets `default` until Louver loads the flag, and for a value that does not match the `schema`. The schema must decode synchronously.
 * @returns The flag, for `get` and the other functions of Louver.
 */
export const make = <Value>(
  key: string,
  options: {
    readonly default: NoInfer<Value>;
    readonly schema: Schema.ConstraintDecoder<Value>;
  }
) => {
  const decode = Option.liftThrowable(
    Schema.decodeUnknownOption(options.schema)
  );

  return {
    default: options.default,
    parse: (value) => decode(value).pipe(Option.flatten, Option.getOrUndefined),
    key,
  } satisfies FlagDefinition<Value>;
};
