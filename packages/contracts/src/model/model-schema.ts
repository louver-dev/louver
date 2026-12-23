import type { Schema, Types } from "effect";

export const modelSchema =
  <Model>() =>
  <Candidate extends Schema.Codec<Model, unknown>>(
    schema: Candidate &
      (Types.Equals<Model, Candidate["Type"]> extends true
        ? unknown
        : "differs from core")
  ) =>
    schema;
