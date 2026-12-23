import { Result, Schema, flow } from "effect";

export const checkJson = <Value>(
  schema: Schema.ConstraintCodec<Value, Value>
) => flow(Schema.decodeUnknownResult(schema), Result.getOrThrow);
