import type { FlagDefinition } from "@louver/core/definition";
import type { Json } from "@louver/core/json";
import { boolean, number, oneOf, string } from "@louver/core/simple-flags";

/**
 * The value if it is valid, or the reasons why it is not.
 *
 * @typeParam Value - The type of a valid value.
 */
export type StandardResult<Value> =
  | { readonly issues?: undefined; readonly value: Value }
  | { readonly issues: readonly object[] };

/**
 * The validation part of the [Standard Schema](https://standardschema.dev) interface.
 *
 * @typeParam Value - The type of a valid value.
 */
export interface StandardSchema<Value> {
  readonly "~standard": {
    readonly validate: (
      value: Json
    ) => Promise<StandardResult<Value>> | StandardResult<Value>;
  };
}

/** Defines a flag. The app gets `default` until Louver loads the flag, and for a value that does not fit. */
export const Flag = {
  /** Defines a flag that is on or off. `default` is `false` if you leave it out. */
  boolean,
  /** Defines a flag with a number. */
  number,
  /** Defines a flag that accepts only the values in its list. */
  oneOf,
  /** Defines a flag with a text. */
  string,
  /**
   * Defines a flag with a [Standard Schema](https://standardschema.dev), for example from Zod, Valibot, or ArkType.
   *
   * @param key - The key of the flag in Louver.
   * @param options - The app gets `default` until Louver loads the flag, and for a value that does not match the `schema`. The schema must validate synchronously.
   * @returns The flag, for `get` and the other functions of Louver.
   */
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
