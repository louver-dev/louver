import type { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Secrets } from "@louver/server/secrets";
import { eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";

/** Creates links that let a new user, or a user who forgot the password, set a password. */
export class PasswordLinks extends Context.Service<
  PasswordLinks,
  {
    /** Creates a link that is valid for 3 days. All earlier links of the user stop working, and every browser needs a code for the next sign-in, if the user has an authenticator app. */
    readonly replace: (
      userId: UserId
    ) => Effect.Effect<typeof PasswordLinkSchema.Type>;
    /** Ends all links of the user, and each permission for a browser to sign in without a code. */
    readonly revoke: (userId: UserId) => Effect.Effect<void>;
  }
>()("@louver/auth/user/password-links/PasswordLinks") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const { create, hash } = yield* Secrets;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;

      const revoke = (userId: UserId) =>
        db
          .delete(verifications)
          .where(eq(verifications.value, userId))
          .pipe(Effect.orDie, Effect.asVoid);

      const replace = Effect.fn("PasswordLinks.replace")(function* (
        userId: UserId
      ) {
        const { secret: token } = yield* create("");
        const now = yield* DateTime.now;
        const createdAt = DateTime.toDate(now);
        const expiresAt = now.pipe(DateTime.add({ days: 3 }), DateTime.toDate);

        yield* revoke(userId);

        yield* db
          .insert(verifications)
          .values({
            createdAt,
            expiresAt,
            id: yield* uuidV7(),
            identifier: yield* hash(`reset-password:${Redacted.value(token)}`),
            updatedAt: createdAt,
            value: userId,
          })
          .pipe(Effect.orDie);

        return { expiresAt, token };
      });

      return { replace, revoke };
    })
  ).pipe(Layer.provide([Secrets.layer, SecureRandom.layerWebCrypto]));
}
