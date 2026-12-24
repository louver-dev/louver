import type { PasswordLinkSchema } from "@louver/contracts/credentials";
import type { UserId } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "../auth-tables.ts";

/** Creates links that let a new user, or a user who forgot the password, set a password. */
export class PasswordLinks extends Context.Service<
  PasswordLinks,
  {
    /** Hashes a token. The database stores only the hash. */
    readonly hash: (identifier: string) => Effect.Effect<string>;
    /** Creates a link that is valid for 3 days. All earlier links of the user stop working. */
    readonly replace: (
      userId: UserId
    ) => Effect.Effect<typeof PasswordLinkSchema.Type>;
    readonly revoke: (userId: UserId) => Effect.Effect<void>;
  }
>()("@louver/auth/user/password-links/PasswordLinks") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const { digestHex } = yield* Digest.Digest;
      const { randomBytes, uuidV7 } = yield* SecureRandom.SecureRandom;

      const hash = (identifier: string) =>
        digestHex(Digest.sha256, new TextEncoder().encode(identifier));

      const revoke = (userId: UserId) =>
        db
          .delete(verifications)
          .where(eq(verifications.value, userId))
          .pipe(Effect.orDie, Effect.asVoid);

      const replace = Effect.fn("PasswordLinks.replace")(function* (
        userId: UserId
      ) {
        const token = Base64Url.encode(yield* randomBytes(32));
        const now = yield* DateTime.now;
        const createdAt = DateTime.toDate(now);
        const expiresAt = DateTime.toDate(DateTime.add(now, { days: 3 }));

        yield* revoke(userId);
        yield* db
          .insert(verifications)
          .values({
            createdAt,
            expiresAt,
            id: yield* uuidV7(),
            identifier: yield* hash(`reset-password:${token}`),
            updatedAt: createdAt,
            value: userId,
          })
          .pipe(Effect.orDie);

        return { expiresAt, token: Redacted.make(token) };
      });

      return { hash, replace, revoke };
    })
  ).pipe(Layer.provide([SecureRandom.layerWebCrypto, Digest.layerWebCrypto]));
}
