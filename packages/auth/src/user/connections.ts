import { AssistantIdSchema } from "@louver/contracts/user/assistant";
import type { UserId } from "@louver/contracts/user/user";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { Secrets } from "@louver/server/secrets";
import { and, eq, inArray, like } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "../auth-tables.ts";
import { Users } from "./users.ts";

type AssistantId = typeof AssistantIdSchema.Type;

/** Decides which assistants can act as a user. A token without a connection is worth nothing. */
export class Connections extends Context.Service<
  Connections,
  {
    /** Connects the assistant that got its first tokens for `code`. Deletes the tokens if the user no longer agrees. */
    readonly start: (code: string) => Effect.Effect<void>;
    /** Ends one connection of the user, or all of them, and returns what ended. The assistant must then ask the user again. */
    readonly end: (which: {
      readonly assistantId?: AssistantId;
      readonly userId: UserId;
    }) => Effect.Effect<readonly { readonly id: string }[]>;
  }
>()("@louver/auth/user/connections") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { hash } = yield* Secrets;
      const { hold } = yield* Users;

      const {
        assistants,
        oauthAccessTokens,
        oauthConsents,
        oauthRefreshTokens,
        verifications,
      } = yield* AuthTables;

      const tokenTables = [oauthAccessTokens, oauthRefreshTokens];

      return Connections.of({
        start: Effect.fn("Connections.start")(function* (code) {
          const codeHash = yield* hash(code);
          const assistantId = AssistantIdSchema.make(codeHash);

          const [token] = yield* db
            .select({
              clientId: oauthAccessTokens.clientId,
              userId: oauthAccessTokens.userId,
            })
            .from(oauthAccessTokens)
            .where(eq(oauthAccessTokens.authorizationCodeId, assistantId))
            .limit(1)
            .pipe(Effect.orDie);

          if (token === undefined) {
            return;
          }

          const { clientId } = token;
          const userId = UserIdSchema.make(token.userId);

          yield* db
            .transaction(
              Effect.gen(function* () {
                yield* hold(userId);

                const agreed = yield* db.$count(
                  oauthConsents,
                  and(
                    eq(oauthConsents.clientId, clientId),
                    eq(oauthConsents.userId, userId)
                  )
                );

                if (agreed === 0) {
                  yield* Effect.forEach(
                    tokenTables,
                    (table) =>
                      db
                        .delete(table)
                        .where(eq(table.authorizationCodeId, assistantId)),
                    { concurrency: 1, discard: true }
                  );

                  return;
                }

                yield* db.insert(assistants).values({
                  ...token,
                  connectedAt: yield* DateTime.nowAsDate,
                  id: assistantId,
                });

                yield* audit.record(
                  events["assistant.connected"].make({ assistantId, userId })
                );
              })
            )
            .pipe(
              Effect.catchTag("UserNotFound", () => Effect.void),
              Effect.provideService(Actor, userId)
            );
        }),

        end: Effect.fn("Connections.end")(
          function* ({ assistantId, userId }) {
            yield* hold(userId);

            const ended = yield* db
              .delete(assistants)
              .where(
                and(
                  eq(assistants.userId, userId),
                  assistantId && eq(assistants.id, assistantId)
                )
              )
              .returning({ clientId: assistants.clientId, id: assistants.id });

            yield* db.delete(oauthConsents).where(
              and(
                eq(oauthConsents.userId, userId),
                assistantId &&
                  inArray(
                    oauthConsents.clientId,
                    Arr.map(ended, ({ clientId }) => clientId)
                  )
              )
            );

            yield* Effect.forEach(
              tokenTables,
              (table) =>
                db
                  .delete(table)
                  .where(
                    and(
                      eq(table.userId, userId),
                      assistantId && eq(table.authorizationCodeId, assistantId)
                    )
                  ),
              { concurrency: 1, discard: true }
            );

            yield* db
              .delete(verifications)
              .where(
                and(
                  like(verifications.value, '%"type":"authorization_code"%'),
                  like(verifications.value, `%"userId":"${userId}"%`)
                )
              );

            yield* Effect.forEach(
              ended,
              ({ id }) =>
                audit.record(
                  events["assistant.disconnected"].make({
                    assistantId: AssistantIdSchema.make(id),
                    userId,
                  })
                ),
              { concurrency: 1, discard: true }
            );

            return ended;
          },
          (body, { userId }) =>
            body.pipe(
              db.transaction,
              Effect.catchTag("UserNotFound", () => Effect.succeed([])),
              Effect.provideService(Actor, userId)
            )
        ),
      });
    })
  ).pipe(Layer.provide([AuthTables.layer, Secrets.layer, Users.layer]));
}
