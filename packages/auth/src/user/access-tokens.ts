import type { AuditEventSchema } from "@louver/contracts/audit/event";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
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
import type { UserId } from "@louver/contracts/user/user";
import { UserNotFound } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { requireSession } from "@louver/server/caller-session";
import { Secrets } from "@louver/server/secrets";
import { and, eq, getColumns } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";

import { tokenLifetime } from "./max-token-lifetime.ts";
import { Users } from "./users.ts";

type AccessToken = typeof AccessTokenSchema.Type;

/** Manages personal access tokens. A client without a browser, for example an MCP client, uses a token to act as a user. */
export class AccessTokens extends Context.Service<
  AccessTokens,
  {
    /** The tokens of the user, oldest first. An expired token is still there, until the daily clean-up deletes it 30 days later. */
    readonly list: (userId: UserId) => Effect.Effect<readonly AccessToken[]>;
    /** Creates a token and returns its secret. The database stores only a hash, so nobody can read the secret again. A time that is not in the future fails with `ExpiryInPast`. If the installation limits the lifetime of tokens, a later time or no time fails with `ExpiryTooLate`. */
    readonly create: (
      userId: UserId,
      token: Pick<AccessToken, "expiresAt" | "limits" | "name">
    ) => Effect.Effect<
      {
        readonly secret: typeof AccessTokenSecretSchema.Type;
        readonly token: AccessToken;
      },
      ExpiryInPast | ExpiryTooLate | UserNotFound
    >;
    /** Changes what a token of the user can do. It works for the next request. The token of another user fails with `AccessTokenNotFound`. */
    readonly limit: (
      userId: UserId,
      id: AccessToken["id"],
      limits: AccessLimits
    ) => Effect.Effect<void, AccessTokenNotFound>;
    /** Deletes a token of the user. The token of another user fails with `AccessTokenNotFound`. */
    readonly delete: (
      userId: UserId,
      id: AccessToken["id"]
    ) => Effect.Effect<void, AccessTokenNotFound>;
    /** Deletes all tokens of the user. */
    readonly deleteAll: (userId: UserId) => Effect.Effect<void>;
  }
>()("@louver/auth/user/access-tokens/AccessTokens") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { hold } = yield* Users;
      const { checkExpiry, expiryOf } = yield* tokenLifetime;

      const { accessTokens } = yield* AuthTables;

      const secrets = yield* Secrets;
      const { uuidV7 } = yield* SecureRandom.SecureRandom;

      const isTokenOf = (userId: UserId, id: AccessToken["id"]) =>
        and(eq(accessTokens.id, id), eq(accessTokens.userId, userId));

      const change = <E, R>(
        changed: Effect.Effect<readonly Pick<AccessToken, "id">[], E, R>,
        event: Extract<
          typeof AuditEventSchema.Type,
          { readonly accessTokenId: AccessToken["id"] }
        >
      ) =>
        db.transaction(
          changed.pipe(
            Effect.filterOrFail(
              Arr.isReadonlyArrayNonEmpty,
              () =>
                new AccessTokenNotFound({ accessTokenId: event.accessTokenId })
            ),
            Effect.andThen(audit.record(event))
          )
        );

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
          { expiresAt, limits, name }
        ) {
          const createdAt = yield* DateTime.nowAsDate;

          yield* checkExpiry(createdAt, expiresAt);

          const { lastCharacters, secret, secretHash } =
            yield* secrets.create("token");

          const uuid = yield* uuidV7();

          const token = {
            createdAt,
            expiresAt,
            lastCharacters,
            limits,
            name,
            id: AccessTokenIdSchema.make(uuid),
          };

          yield* db.transaction(
            Effect.gen(function* () {
              yield* requireSession(() => new UserNotFound({ userId }));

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
                  limits,
                  userId,
                })
              );
            })
          );

          return { secret: AccessTokenSecretSchema.make(secret), token };
        }),

        limit: Effect.fn("AccessTokens.limit")(
          (userId, accessTokenId, limits) =>
            change(
              Effect.andThen(
                requireSession(
                  () => new AccessTokenNotFound({ accessTokenId })
                ),
                db
                  .update(accessTokens)
                  .set({ limits })
                  .where(isTokenOf(userId, accessTokenId))
                  .returning({ id: accessTokens.id })
              ),
              events["accessToken.limited"].make({
                accessTokenId,
                limits,
                userId,
              })
            )
        ),

        delete: Effect.fn("AccessTokens.delete")((userId, accessTokenId) =>
          change(
            db
              .delete(accessTokens)
              .where(isTokenOf(userId, accessTokenId))
              .returning({ id: accessTokens.id }),
            events["accessToken.deleted"].make({ accessTokenId, userId })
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
