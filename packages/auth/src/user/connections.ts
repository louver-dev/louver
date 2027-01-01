import type { AccessLimits } from "@louver/contracts/user/access-limits";
import {
  AssistantIdSchema,
  AssistantNotFound,
} from "@louver/contracts/user/assistant";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { CallerSession, requireSession } from "@louver/server/caller-session";
import { Secrets } from "@louver/server/secrets";
import { and, eq, inArray } from "drizzle-orm";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "#auth/auth-tables.ts";

import { Users } from "./users.ts";
import { withoutTokens } from "./without-tokens.ts";

type AssistantId = typeof AssistantIdSchema.Type;

/** Decides which assistants can act as a user, and what each of them can do. A token without a connection is worth nothing. */
export class Connections extends Context.Service<
  Connections,
  {
    /** Stores that the user lets the assistant with this `code` act for them. */
    readonly agree: (answer: {
      readonly clientId: string;
      readonly code: string;
      readonly limits: AccessLimits;
      readonly userId: UserId;
    }) => Effect.Effect<void, Unauthorized>;
    /** Records that the assistant got its first tokens for `code`. Deletes the tokens if the user no longer agrees. */
    readonly start: (code: string) => Effect.Effect<void>;
    /** Changes what an assistant of the user can do. It works for the next request. */
    readonly limit: (
      which: {
        readonly assistantId: AssistantId;
        readonly userId: UserId;
      },
      limits: AccessLimits
    ) => Effect.Effect<void, AssistantNotFound>;
    /** Ends one connection of the user, or all of them, and returns what ended. An assistant that the user agreed to, and that did not get its tokens yet, does not get them any more. */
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

      const { assistants, oauthAccessTokens, oauthRefreshTokens } =
        yield* AuthTables;

      const tokenTables = [oauthAccessTokens, oauthRefreshTokens];
      const hasNoToken = yield* withoutTokens;

      return Connections.of({
        agree: Effect.fn("Connections.agree")(
          function* ({ clientId, code, limits, userId }) {
            const connectedAt = yield* DateTime.nowAsDate;

            yield* Effect.flatten(CallerSession);

            yield* hold(userId);

            const id = yield* hash(code);

            yield* db
              .insert(assistants)
              .values({ clientId, connectedAt, id, limits, userId });
          },
          (body) =>
            body.pipe(
              db.transaction,
              Effect.catchTag("UserNotFound", () => Effect.void)
            )
        ),

        start: Effect.fn("Connections.start")(function* (code) {
          const codeHash = yield* hash(code);
          const assistantId = AssistantIdSchema.make(codeHash);

          yield* db.transaction(
            Effect.gen(function* () {
              const [connection] = yield* db
                .update(assistants)
                .set({ connectedAt: yield* DateTime.nowAsDate })
                .where(eq(assistants.id, assistantId))
                .returning({
                  limits: assistants.limits,
                  userId: assistants.userId,
                });

              if (connection === undefined) {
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

              const { limits, userId } = connection;

              yield* audit
                .record(
                  events["assistant.connected"].make({
                    assistantId,
                    limits,
                    userId,
                  })
                )
                .pipe(Effect.provideService(Actor, userId));
            })
          );
        }),

        limit: Effect.fn("Connections.limit")(
          ({ assistantId, userId }, limits) =>
            db.transaction(
              Effect.gen(function* () {
                yield* requireSession(
                  () => new AssistantNotFound({ assistantId })
                );

                const changed = yield* db
                  .update(assistants)
                  .set({ limits })
                  .where(
                    and(
                      eq(assistants.id, assistantId),
                      eq(assistants.userId, userId)
                    )
                  )
                  .returning({ id: assistants.id });

                if (changed.length === 0) {
                  return yield* new AssistantNotFound({ assistantId });
                }

                return yield* audit.record(
                  events["assistant.limited"].make({
                    assistantId,
                    limits,
                    userId,
                  })
                );
              })
            )
        ),

        end: Effect.fn("Connections.end")(
          function* ({ assistantId, userId }) {
            yield* hold(userId);

            yield* db
              .delete(assistants)
              .where(
                and(
                  eq(assistants.userId, userId),
                  hasNoToken,
                  assistantId &&
                    inArray(
                      assistants.clientId,
                      db
                        .select({ clientId: assistants.clientId })
                        .from(assistants)
                        .where(eq(assistants.id, assistantId))
                    )
                )
              );

            const ended = yield* db
              .delete(assistants)
              .where(
                and(
                  eq(assistants.userId, userId),
                  assistantId && eq(assistants.id, assistantId)
                )
              )
              .returning({ id: assistants.id });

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
