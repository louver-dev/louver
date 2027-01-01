import * as Schema from "effect/Schema";

/** What is wrong, and where. */
export const Problems = Schema.Array(
  Schema.Struct({ at: Schema.String, problem: Schema.String })
);
