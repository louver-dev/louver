import type * as Schema from "effect/Schema";
import type * as Types from "effect/Types";

export const modelSchema =
  <Model>() =>
  <Candidate extends Schema.Codec<Model, unknown>>(
    schema: Candidate &
      (Types.Equals<Model, Candidate["Type"]> extends true
        ? unknown
        : "differs from core")
  ) =>
    schema;
