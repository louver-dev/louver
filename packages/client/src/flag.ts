import type { FlagDefinition } from "@louver/core/definition";
import { simpleFlags } from "@louver/core/definition";
import type { Json } from "@louver/core/flag";

import type { StandardSchema } from "#client/standard-schema.ts";

/** Defines the flags of an app. The default is what the app gets until Louver answers. `make` takes any schema that follows Standard Schema, for example of Zod, Valibot or ArkType. The schema has to answer at once, without a promise. */
export const Flag = {
  ...simpleFlags,
  make: <Value>(
    key: string,
    options: {
      readonly default: NoInfer<Value>;
      readonly schema: StandardSchema<Value>;
    }
  ) => {
    let latest:
      | { readonly raw: Json; readonly value?: Value | undefined }
      | undefined;

    const validate = (raw: Json) => {
      const result = options.schema["~standard"].validate(raw);

      if ("then" in result) {
        void Promise.allSettled([result]);
      }

      return "then" in result || result.issues !== undefined
        ? undefined
        : result.value;
    };

    const read = (raw: Json) => {
      try {
        return { raw, value: validate(raw) };
      } catch {
        return { raw };
      }
    };

    return {
      default: options.default,
      parse: (raw) => {
        if (latest?.raw !== raw) {
          latest = read(raw);
        }

        return latest.value;
      },
      key,
    } satisfies FlagDefinition<Value>;
  },
};
