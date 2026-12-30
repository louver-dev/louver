import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** Sends a value as JSON text, and gives what arrives on the other side. */
export const send = Effect.fnUntraced(function* <S extends Schema.Top>(
  schema: S,
  value: S["Type"]
) {
  const TextSchema = schema.pipe(Schema.toCodecJson, Schema.fromJsonString);
  const text = yield* Schema.encodeEffect(TextSchema)(value);

  return yield* Schema.decodeEffect(TextSchema)(text);
});
