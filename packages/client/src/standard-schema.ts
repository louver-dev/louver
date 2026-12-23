import type { Json } from "@louver/core/flag";

export type StandardResult<Value> =
  | { readonly issues?: undefined; readonly value: Value }
  | { readonly issues: readonly object[] };

/** The part of https://standardschema.dev that reading a flag needs. */
export interface StandardSchema<Value> {
  readonly "~standard": {
    readonly validate: (
      value: Json
    ) => Promise<StandardResult<Value>> | StandardResult<Value>;
  };
}
