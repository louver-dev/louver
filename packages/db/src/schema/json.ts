import * as Fn from "effect/Function";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

export const checkJson = <Value>(
  schema: Schema.ConstraintCodec<Value, Value>
) => Fn.flow(Schema.decodeUnknownResult(schema), Result.getOrThrow);
