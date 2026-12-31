import type { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Secrets } from "@louver/server/secrets";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import type * as Duration from "effect/Duration";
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
    /** Creates one more link, which is valid for 1 hour. The earlier links keep working, so nobody can end the link of somebody else with it. */
    readonly add: (userId: UserId) => Effect.Effect<Link>;
    /** Ends all links of the user except one. Run it in the transaction that uses up that one, so that two links never both set a password. */
    readonly keepOnly: (
      link: Pick<Link, "id"> & { readonly userId: UserId }
    ) => Effect.Effect<void>;
    /** Loads a link, as long as it works. */
    readonly load: (id: string) => Effect.Effect<Option.Option<Link>>;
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

      const keepOnly = Effect.fn("PasswordLinks.keepOnly")(function* ({
        id,
        userId,
      }: Pick<Link, "id"> & { readonly userId: UserId }) {
        yield* db
          .update(users)
          .set({ owner: sql`${users.owner}` })
          .where(eq(users.id, userId));

        yield* db
          .delete(verifications)
          .where(
            and(eq(verifications.value, userId), ne(verifications.id, id))
          );
      }, Effect.orDie);

      const insert = Effect.fnUntraced(function* (
        userId: UserId,
        lifetime: Duration.Input
      ) {
        const id = yield* uuidV7();
        const { identifier, token } = yield* secretsOf(id);
        const now = yield* DateTime.now;
        const createdAt = DateTime.toDate(now);

        const expiresAt = now.pipe(
          DateTime.addDuration(lifetime),
          DateTime.toDate
        );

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
          .select({ expiresAt: verifications.expiresAt })
          .from(verifications)
          .where(
            and(
              eq(verifications.id, id),
              eq(verifications.identifier, identifier),
              gt(verifications.expiresAt, now)
            )
          )
          .pipe(Effect.orDie);

        return Option.map(Arr.head(found), ({ expiresAt }) => ({
          expiresAt,
          id,
          token,
        }));
      });

      return {
        keepOnly,
        load,
        revoke,
        add: Effect.fn("PasswordLinks.add")((userId) =>
          insert(userId, "1 hour")
        ),
        replace: Effect.fn("PasswordLinks.replace")((userId) =>
          Effect.andThen(revoke(userId), insert(userId, "3 days"))
        ),
      };
    })
  ).pipe(Layer.provide([Secrets.layer, SecureRandom.layerWebCrypto]));
}
