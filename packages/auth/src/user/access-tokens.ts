import type { AccessTokenSchema } from "@louver/contracts/user/access-token";
import {
  AccessTokenIdSchema,
  AccessTokenNotFound,
  AccessTokenSecretSchema,
} from "@louver/contracts/user/access-token";
import type {
  ExpiryInPast,
  ExpiryTooLate,
} from "@louver/contracts/user/token-expiry";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import type {
  UserId,
  UserNotFound,
  UserSchema,
} from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { Secrets } from "@louver/server/secrets";
import {
  and,
  eq,
  getColumns,
  gt,
  inArray,
  isNull,
  like,
  or,
} from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Struct from "effect/Struct";

import { AuthTables } from "../auth-tables.ts";
import { assistantScope } from "./assistants.ts";
import { tokenLifetime } from "./max-token-lifetime.ts";
import { Users } from "./users.ts";
import { userColumns } from "./writes.ts";

type AccessToken = typeof AccessTokenSchema.Type;

const bearer = /^bearer +(?<secret>\S+)$/iu;

/** Manages personal access tokens, and finds the user of a token. A client without a browser, for example an MCP client, uses a token to act as a user. */
export class AccessTokens extends Context.Service<
  AccessTokens,
  {
    /** The tokens of the user, oldest first. It includes expired tokens. */
    readonly list: (userId: UserId) => Effect.Effect<readonly AccessToken[]>;
    /** Creates a token and returns its secret. The database stores only a hash, so nobody can read the secret again. A time that is not in the future fails with `ExpiryInPast`. If the installation limits the lifetime of tokens, a later time or no time fails with `ExpiryTooLate`. */
    readonly create: (
      userId: UserId,
      token: Pick<AccessToken, "expiresAt" | "name">
    ) => Effect.Effect<
      {
        readonly secret: typeof AccessTokenSecretSchema.Type;
        readonly token: AccessToken;
      },
      ExpiryInPast | ExpiryTooLate | UserNotFound
    >;
    /** Deletes a token of the user. The token of another user fails with `AccessTokenNotFound`. */
    readonly delete: (
      userId: UserId,
      id: AccessToken["id"]
    ) => Effect.Effect<void, AccessTokenNotFound>;
    /** Deletes all tokens of the user. */
    readonly deleteAll: (userId: UserId) => Effect.Effect<void>;
    /** Finds the user of the token in the `Authorization: Bearer <secret>` header. The token is a personal access token, or one that an assistant got with OAuth. */
    readonly authenticate: (
      headers: Headers.Headers
    ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>;
  }
>()("@louver/auth/user/access-tokens/AccessTokens") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { hold } = yield* Users;
      const { checkExpiry, expiryOf, cutoff } = yield* tokenLifetime;

      const { accessTokens, assistants, oauthAccessTokens, users } =
        yield* AuthTables;

      const secrets = yield* Secrets;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;

      return AccessTokens.of({
        list: Effect.fn("AccessTokens.list")((userId) =>
          db
            .select(
              Struct.omit(getColumns(accessTokens), ["secretHash", "userId"])
            )
            .from(accessTokens)
            .where(eq(accessTokens.userId, userId))
            .orderBy(accessTokens.id)
            .pipe(
              Effect.map(
                Arr.map((token) =>
                  Struct.assign(token, {
                    expiresAt: expiryOf(
                      token.createdAt,
                      Option.fromNullOr(token.expiresAt)
                    ),
                  })
                )
              ),
              Effect.orDie
            )
        ),

        create: Effect.fn("AccessTokens.create")(function* (
          userId,
          { expiresAt, name }
        ) {
          const createdAt = yield* DateTime.nowAsDate;

          yield* checkExpiry(createdAt, expiresAt);

          const { lastCharacters, secret, secretHash } =
            yield* secrets.create("louver_token_");

          const uuid = yield* uuidV7();

          const token = {
            createdAt,
            expiresAt,
            lastCharacters,
            name,
            id: AccessTokenIdSchema.make(uuid),
          };

          yield* db.transaction(
            Effect.gen(function* () {
              yield* hold(userId);

              yield* db
                .insert(accessTokens)
                .values({
                  ...token,
                  expiresAt: Option.getOrNull(expiresAt),
                  secretHash,
                  userId,
                })
                .pipe(Effect.orDie);

              yield* audit.record(
                events["accessToken.created"].make({
                  accessTokenId: token.id,
                  userId,
                })
              );
            })
          );

          return { secret: AccessTokenSecretSchema.make(secret), token };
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

        deleteAll: Effect.fn("AccessTokens.deleteAll")((userId) =>
          db
            .transaction(
              Effect.gen(function* () {
                const deleted = yield* db
                  .delete(accessTokens)
                  .where(eq(accessTokens.userId, userId))
                  .returning({ id: accessTokens.id });

                yield* Effect.forEach(
                  deleted,
                  ({ id }) =>
                    audit.record(
                      events["accessToken.deleted"].make({
                        accessTokenId: id,
                        userId,
                      })
                    ),
                  { concurrency: 1, discard: true }
                );
              })
            )
            .pipe(Effect.provideService(Actor, userId))
        ),

        authenticate: Effect.fn("AccessTokens.authenticate")(
          function* (headers) {
            const secret = bearer.exec(headers["authorization"] ?? "")
              ?.groups?.["secret"];

            if (secret === undefined) {
              return yield* new Unauthorized();
            }

            const secretHash = yield* secrets.hash(secret);

            const now = yield* DateTime.nowAsDate;

            const personal = db
              .select({ userId: accessTokens.userId })
              .from(accessTokens)
              .where(
                and(
                  eq(accessTokens.secretHash, secretHash),
                  or(
                    isNull(accessTokens.expiresAt),
                    gt(accessTokens.expiresAt, now)
                  ),
                  cutoff(now).pipe(
                    Option.map((time) => gt(accessTokens.createdAt, time)),
                    Option.getOrUndefined
                  )
                )
              );

            const fromSignIn = db
              .select({ userId: oauthAccessTokens.userId })
              .from(oauthAccessTokens)
              .innerJoin(
                assistants,
                eq(assistants.id, oauthAccessTokens.authorizationCodeId)
              )
              .where(
                and(
                  eq(oauthAccessTokens.token, secretHash),
                  gt(oauthAccessTokens.expiresAt, now),
                  isNull(oauthAccessTokens.revoked),
                  like(oauthAccessTokens.scopes, `%"${assistantScope}"%`)
                )
              );

            const [user] = yield* db
              .select(userColumns({ users }))
              .from(users)
              .where(
                or(inArray(users.id, personal), inArray(users.id, fromSignIn))
              )
              .pipe(Effect.orDie);

            return user ?? (yield* new Unauthorized());
          }
        ),
      });
    })
  ).pipe(
    Layer.provide([
      AuthTables.layer,
      Secrets.layer,
      Users.layer,
      SecureRandom.layerWebCrypto,
    ])
  );
}
