import type { PasswordLinkSchema } from "@louver/contracts/credentials";
import type { UserId } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Redacted } from "effect";
import * as Digest from "effect/crypto/Digest";
import { SecureRandom, layerWebCrypto } from "effect/crypto/SecureRandom";
import * as Base64Url from "effect/encoding/Base64Url";

import { AuthTables } from "#auth/auth-tables.ts";

/** Links that set a password, for somebody new and for somebody who forgot it. Better Auth redeems them as its password resets. */
export class PasswordLinks extends Context.Service<
  PasswordLinks,
  {
    /** The database keeps this instead of the token, so that nobody who reads the database can use a link. */
    readonly hash: (identifier: string) => Effect.Effect<string>;
    /** Earlier links of the user stop working. */
    readonly replace: (
      userId: UserId
    ) => Effect.Effect<typeof PasswordLinkSchema.Type>;
    readonly revoke: (userId: UserId) => Effect.Effect<void>;
  }
>()("@louver/auth/password-links/PasswordLinks") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const { digestHex } = yield* Digest.Digest;
      const { randomBytes, uuidV7 } = yield* SecureRandom;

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
  ).pipe(Layer.provide([layerWebCrypto, Digest.layerWebCrypto]));
}
