import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Layer from "effect/Layer";

/** Creates secrets of 43 random characters that are safe in a URL, and hashes them. Store only the hash. */
export class Secrets extends Context.Service<Secrets>()(
  "@louver/server/secret/secrets",
  {
    make: Effect.gen(function* () {
      const { digestHex } = yield* Digest.Digest;
      const { randomBytes } = yield* SecureRandom.SecureRandom;

      return {
        create: Effect.map(randomBytes(32), Base64Url.encode),
        hash: (secret: string) =>
          digestHex(Digest.sha256, new TextEncoder().encode(secret)),
      };
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide([SecureRandom.layerWebCrypto, Digest.layerWebCrypto])
  );
}
