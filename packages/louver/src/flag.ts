import type { FlagDefinition } from "@louver/core/definition";
import { simpleFlags } from "@louver/core/definition";
import { Option, Schema } from "effect";

/** Defines the flags of an app. The default is what the app gets until Louver answers. The schema has to decode at once, without a promise. */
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
      parse: (value) => Option.getOrUndefined(Option.flatten(decode(value))),
      key,
    } satisfies FlagDefinition<Value>;
  },
};
