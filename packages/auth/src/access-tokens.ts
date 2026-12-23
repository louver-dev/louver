import type { AccessTokenSchema } from "@louver/contracts/access-token";
import {
  AccessTokenIdSchema,
  AccessTokenNotFound,
  AccessTokenSecretSchema,
} from "@louver/contracts/access-token";
import type { Name } from "@louver/contracts/text";
import { Unauthorized } from "@louver/contracts/unauthorized";
import type { UserId, UserNotFound, UserSchema } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { Audit, events } from "@louver/server/audit";
import { and, eq, getColumns } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import type * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import { makeUserWrites } from "#auth/user-writes.ts";
import { Users } from "#auth/users.ts";

type AccessToken = typeof AccessTokenSchema.Type;

const bearer = /^bearer +(?<secret>\S+)$/iu;

/** Manages personal access tokens. A client without a browser, for example an MCP client, uses one to act as a user. */
export class AccessTokens extends Context.Service<
  AccessTokens,
  {
    /** The tokens of the user, oldest first. */
    readonly list: (userId: UserId) => Effect.Effect<readonly AccessToken[]>;
    /** Creates a token and returns its secret. The database stores only a hash, so nobody can read the secret again. */
    readonly create: (
      userId: UserId,
      name: Name
    ) => Effect.Effect<
      {
        readonly secret: typeof AccessTokenSecretSchema.Type;
        readonly token: AccessToken;
      },
      UserNotFound
    >;
    /** Deletes a token of the user. The token of another user fails with `AccessTokenNotFound`. */
    readonly delete: (
      userId: UserId,
      id: AccessToken["id"]
    ) => Effect.Effect<void, AccessTokenNotFound>;
    /** Finds the user of the token in the `Authorization: Bearer <secret>` header. */
    readonly authenticate: (
      headers: Headers.Headers
    ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>;
  }
>()("@louver/auth/access-tokens/AccessTokens") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { hold } = yield* Users;
      const { accessTokens, users } = yield* AuthTables;
      const { columns: userColumns } = yield* makeUserWrites;
      const { digestHex } = yield* Digest.Digest;
      const { randomBytes, uuidV7 } = yield* SecureRandom.SecureRandom;

      const hash = (secret: string) =>
        digestHex(Digest.sha256, new TextEncoder().encode(secret));

      return AccessTokens.of({
        list: Effect.fn("AccessTokens.list")((userId) =>
          db
            .select(
              Struct.omit(getColumns(accessTokens), ["secretHash", "userId"])
            )
            .from(accessTokens)
            .where(eq(accessTokens.userId, userId))
            .orderBy(accessTokens.id)
            .pipe(Effect.orDie)
        ),

        create: Effect.fn("AccessTokens.create")(function* (userId, name) {
          const random = Base64Url.encode(yield* randomBytes(32));

          const secret = AccessTokenSecretSchema.make(
            Redacted.make(`louver_token_${random}`)
          );

          const secretHash = yield* hash(Redacted.value(secret));

          const token = {
            createdAt: yield* DateTime.nowAsDate,
            id: AccessTokenIdSchema.make(yield* uuidV7()),
            lastCharacters: random.slice(-4),
            name,
          };

          yield* db.transaction(
            Effect.gen(function* () {
              yield* hold(userId);
              yield* db
                .insert(accessTokens)
                .values({ ...token, secretHash, userId })
                .pipe(Effect.orDie);
              yield* audit.record(
                events["accessToken.created"].make({
                  accessTokenId: token.id,
                  userId,
                })
              );
            })
          );

          return { secret, token };
        }),

        delete: Effect.fn("AccessTokens.delete")((userId, accessTokenId) =>
          db.transaction(
            Effect.gen(function* () {
              const deleted = yield* db
                .delete(accessTokens)
                .where(
                  and(
                    eq(accessTokens.id, accessTokenId),
                    eq(accessTokens.userId, userId)
                  )
                )
                .returning({ id: accessTokens.id })
                .pipe(Effect.orDie);

              if (deleted.length === 0) {
                return yield* new AccessTokenNotFound({ accessTokenId });
              }

              return yield* audit.record(
                events["accessToken.deleted"].make({ accessTokenId, userId })
              );
            })
          )
        ),

        authenticate: Effect.fn("AccessTokens.authenticate")(
          function* (headers) {
            const secret = bearer.exec(headers["authorization"] ?? "")
              ?.groups?.["secret"];

            if (secret === undefined) {
              return yield* new Unauthorized();
            }

            const [user] = yield* db
              .select(userColumns)
              .from(accessTokens)
              .innerJoin(users, eq(users.id, accessTokens.userId))
              .where(eq(accessTokens.secretHash, yield* hash(secret)))
              .pipe(Effect.orDie);

            return user ?? (yield* new Unauthorized());
          }
        ),
      });
    })
  ).pipe(
    Layer.provide([
      AuthTables.layer,
      Digest.layerWebCrypto,
      Users.layer,
      SecureRandom.layerWebCrypto,
    ])
  );
}
