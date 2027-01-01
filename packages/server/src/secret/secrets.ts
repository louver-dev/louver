import { secretPrefixes } from "@louver/contracts/secret";
import type { SecretKind } from "@louver/contracts/secret";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

const randomLength = 32;
const shownFrom = -4;

/** Creates secrets of 43 random characters that are safe in a URL, and hashes them. Store only the hash. */
export class Secrets extends Context.Service<
  Secrets,
  {
    /** The secret starts with the prefix of its kind. */
    readonly create: (kind: SecretKind) => Effect.Effect<{
      /** Shown to people so that they recognize the secret. */
      readonly lastCharacters: string;
      readonly secret: Redacted.Redacted;
      readonly secretHash: string;
    }>;
    readonly hash: (secret: string) => Effect.Effect<string>;
  }
>()("@louver/server/secret/secrets") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { digestHex } = yield* Digest.Digest;
      const { randomBytes } = yield* SecureRandom.SecureRandom;

      const hash = (secret: string) =>
        digestHex(Digest.sha256, new TextEncoder().encode(secret));

      return {
        create: Effect.fnUntraced(function* (kind) {
          const random = yield* randomBytes(randomLength);
          const secret = `${secretPrefixes[kind]}${Base64Url.encode(random)}`;

          return {
            lastCharacters: Str.slice(secret, shownFrom),
            secret: Redacted.make(secret),
            secretHash: yield* hash(secret),
          };
        }),
        hash,
      };
    })
  ).pipe(Layer.provide([SecureRandom.layerWebCrypto, Digest.layerWebCrypto]));
}
