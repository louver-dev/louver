import type { FlagDefinition } from "@louver/core/definition";
import { simpleFlags } from "@louver/core/definition";

import type { StandardSchema } from "#client/standard-schema.ts";

/** Defines the flags of an app. The default is what the app gets until Louver answers. `make` takes any schema that follows Standard Schema, for example of Zod, Valibot or ArkType. */
export const Flag = {
  ...simpleFlags,
  make: <Value>(
    key: string,
    options: {
      readonly default: NoInfer<Value>;
      readonly schema: StandardSchema<Value>;
    }
  ) =>
    ({
      default: options.default,
      parse: (value) => {
        const result = options.schema["~standard"].validate(value);

        return "then" in result || result.issues !== undefined
          ? undefined
          : result.value;
      },
      key,
    }) satisfies FlagDefinition<Value>,
};
