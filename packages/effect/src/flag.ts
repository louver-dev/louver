import type { FlagDefinition } from "@louver/core/definition";
import { simpleFlags } from "@louver/core/definition";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** Defines a flag. The app gets `default` until Louver loads the flag. The schema must decode synchronously. */
export const Flag = {
  ...simpleFlags,
  make: <Value>(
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
      parse: (value) =>
        decode(value).pipe(Option.flatten, Option.getOrUndefined),
      key,
    } satisfies FlagDefinition<Value>;
  },
};
