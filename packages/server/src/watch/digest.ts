import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** Gives a value a name. Equal values always have the same name, also after a restart. */
export const digestMaker = Effect.map(
  Digest.Digest,
  ({ digestHex }) =>
    <A, I>(schema: Schema.Codec<A, I>) => {
      const encode = Schema.encodeEffect(Schema.fromJsonString(schema));

      return (value: A) =>
        Effect.suspend(() => encode(value)).pipe(
          Effect.orDie,
          Effect.flatMap((text) =>
            digestHex(Digest.sha256, new TextEncoder().encode(text))
          ),
          Effect.uninterruptible
        );
    }
);
