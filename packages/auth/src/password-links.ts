import type { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Secrets } from "@louver/server/secrets";
import { and, eq, gt } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { AuthSecret } from "#auth/auth-secret.ts";
import { AuthTables } from "#auth/auth-tables.ts";

type Link = typeof PasswordLinkSchema.Type & { readonly id: string };

/** Creates links that let a new user, or a user who forgot the password, set a password. */
export class PasswordLinks extends Context.Service<
  PasswordLinks,
  {
    /** Creates a link that is valid for 3 days. All earlier links of the user stop working, and every browser needs a code for the next sign-in, if the user has an authenticator app. */
    readonly replace: (userId: UserId) => Effect.Effect<Link>;
    /** Loads a link and its user, as long as the link works. */
    readonly load: (id: string) => Effect.Effect<
      Option.Option<
        Link & {
          readonly user: { readonly email: string; readonly name: string };
        }
      >
    >;
    /** Ends all links of the user, and each permission for a browser to sign in without a code. */
    readonly revoke: (userId: UserId) => Effect.Effect<void>;
  }
>()("@louver/auth/password-links/PasswordLinks") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { users, verifications } = yield* AuthTables;
      const { hash } = yield* Secrets;
      const { sign } = yield* AuthSecret;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;

      const secretsOf = Effect.fnUntraced(function* (id: string) {
        const tag = yield* sign(`louver password link ${id}`);
        const token = Base64Url.encode(tag);

        return {
          identifier: yield* hash(`reset-password:${token}`),
          token: Redacted.make(token),
        };
      });

      const revoke = (userId: UserId) =>
        db
          .delete(verifications)
          .where(eq(verifications.value, userId))
          .pipe(Effect.orDie, Effect.asVoid);

      const replace = Effect.fn("PasswordLinks.replace")(function* (
        userId: UserId
      ) {
        const id = yield* uuidV7();
        const { identifier, token } = yield* secretsOf(id);
        const now = yield* DateTime.now;
        const createdAt = DateTime.toDate(now);
        const expiresAt = now.pipe(DateTime.add({ days: 3 }), DateTime.toDate);

        yield* revoke(userId);

        yield* db
          .insert(verifications)
          .values({
            createdAt,
            expiresAt,
            id,
            identifier,
            updatedAt: createdAt,
            value: userId,
          })
          .pipe(Effect.orDie);

        return { expiresAt, id, token };
      });

      const load = Effect.fn("PasswordLinks.load")(function* (id: string) {
        const { identifier, token } = yield* secretsOf(id);
        const now = yield* DateTime.nowAsDate;

        const found = yield* db
          .select({
            email: users.email,
            expiresAt: verifications.expiresAt,
            name: users.name,
          })
          .from(verifications)
          .innerJoin(users, eq(users.id, verifications.value))
          .where(
            and(
              eq(verifications.id, id),
              eq(verifications.identifier, identifier),
              gt(verifications.expiresAt, now)
            )
          )
          .pipe(Effect.orDie);

        return Option.map(Arr.head(found), ({ expiresAt, ...user }) => ({
          expiresAt,
          id,
          token,
          user,
        }));
      });

      return { load, replace, revoke };
    })
  ).pipe(Layer.provide([Secrets.layer, SecureRandom.layerWebCrypto]));
}
