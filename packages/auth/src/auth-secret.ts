import { AuthSecretSchema } from "@louver/contracts/user/credentials";
import * as Context from "effect/Context";
import * as Mac from "effect/crypto/Mac";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

const checkSecret = Schema.decodeEffect(Schema.toType(AuthSecretSchema));
const encoder = new TextEncoder();

/** The secret of an installation. */
export class AuthSecret extends Context.Service<
  AuthSecret,
  {
    /** Computes 32 bytes that nobody can compute without the secret. The same text always gives the same bytes. */
    readonly sign: (text: string) => Effect.Effect<Uint8Array>;
    readonly value: Redacted.Redacted;
  }
>()("@louver/auth/auth-secret/AuthSecret") {
  /** It must have at least 32 random characters, or the app does not start. A new secret signs out all users, and the codes from their authenticator apps stop working. */
  static readonly layer = (value: Redacted.Redacted) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        yield* value.pipe(checkSecret, Effect.orDie);

        const { sign } = yield* Mac.Mac;

        const key = yield* Mac.key(
          Mac.hmacSha256,
          encoder.encode(Redacted.value(value))
        ).pipe(Effect.orDie);

        return {
          sign: (text: string) => Effect.orDie(sign(key, encoder.encode(text))),
          value,
        };
      })
    ).pipe(
      Layer.provide(Mac.layerWebCrypto),
      Layer.provide(SecureRandom.layerWebCrypto)
    );
}
