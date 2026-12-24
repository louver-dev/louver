import type { AssistantSchema } from "@louver/contracts/user/assistant";
import {
  AssistantIdSchema,
  AssistantNotFound,
} from "@louver/contracts/user/assistant";
import type { UserId } from "@louver/contracts/user/user";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { Secrets } from "@louver/server/secrets";
import { and, eq, gt, isNull, max } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "../auth-tables.ts";

/** An access token with this scope lets an assistant act as its user. */
export const assistantScope = "mcp";

type Assistant = typeof AssistantSchema.Type;

/** Manages the assistants that a user connected with OAuth. */
export class Assistants extends Context.Service<
  Assistants,
  {
    /** The assistants that can still act as the user, oldest first. */
    readonly list: (userId: UserId) => Effect.Effect<readonly Assistant[]>;
    /** Connects the assistant that got its first tokens for `code`. The tokens are worth nothing if the user no longer agrees. */
    readonly connect: (code: string) => Effect.Effect<void>;
    /** Ends the access of an assistant at once. To connect again, it must ask the user. */
    readonly disconnect: (
      userId: UserId,
      id: Assistant["id"]
    ) => Effect.Effect<void, AssistantNotFound>;
    /** Ends the access of all assistants of the user at once. */
    readonly disconnectAll: (userId: UserId) => Effect.Effect<void>;
  }
>()("@louver/auth/user/assistants") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { hash } = yield* Secrets;

      const {
        assistants,
        oauthAccessTokens,
        oauthClients,
        oauthConsents,
        oauthRefreshTokens,
      } = yield* AuthTables;

      const tokenTables = [oauthAccessTokens, oauthRefreshTokens];

      const deleteTokens = (assistantId: string) =>
        Effect.forEach(
          tokenTables,
          (table) =>
            db.delete(table).where(eq(table.authorizationCodeId, assistantId)),
          { concurrency: 1, discard: true }
        );

      return Assistants.of({
        list: Effect.fn("Assistants.list")(function* (userId) {
          const now = yield* DateTime.nowAsDate;

          const isLive = ({
            expiresAt,
            revoked,
            userId: owner,
          }: Readonly<
            Record<"expiresAt" | "revoked" | "userId", SQLiteColumn>
          >) => and(eq(owner, userId), gt(expiresAt, now), isNull(revoked));

          const tokens = db
            .select({
              assistantId: oauthAccessTokens.authorizationCodeId,
              createdAt: oauthAccessTokens.createdAt,
            })
            .from(oauthAccessTokens)
            .where(isLive(oauthAccessTokens))
            .unionAll(
              db
                .select({
                  assistantId: oauthRefreshTokens.authorizationCodeId,
                  createdAt: oauthRefreshTokens.createdAt,
                })
                .from(oauthRefreshTokens)
                .where(isLive(oauthRefreshTokens))
            )
            .as("tokens");

          const rows = yield* db
            .select({
              clientId: assistants.clientId,
              connectedAt: assistants.connectedAt,
              id: assistants.id,
              lastSeenAt: max(tokens.createdAt),
              name: oauthClients.name,
            })
            .from(assistants)
            .innerJoin(
              oauthClients,
              eq(oauthClients.clientId, assistants.clientId)
            )
            .innerJoin(tokens, eq(tokens.assistantId, assistants.id))
            .groupBy(assistants.id, oauthClients.name)
            .orderBy(assistants.connectedAt, assistants.id)
            .pipe(Effect.orDie);

          return Arr.map(
            rows,
            ({ clientId, connectedAt, id, lastSeenAt, name }) => {
              const { host } = new URL(clientId);

              return {
                connectedAt,
                id: AssistantIdSchema.make(id),
                lastSeenAt: lastSeenAt ?? connectedAt,
                name: name ?? host,
                website: host,
              };
            }
          );
        }),

        connect: Effect.fn("Assistants.connect")(function* (code) {
          const codeHash = yield* hash(code);
          const assistantId = AssistantIdSchema.make(codeHash);
          const now = yield* DateTime.nowAsDate;

          yield* db.transaction(
            Effect.gen(function* () {
              const [token] = yield* db
                .select({
                  clientId: oauthAccessTokens.clientId,
                  userId: oauthAccessTokens.userId,
                })
                .from(oauthAccessTokens)
                .where(eq(oauthAccessTokens.authorizationCodeId, assistantId))
                .limit(1);

              if (token === undefined) {
                return;
              }

              const userId = UserIdSchema.make(token.userId);

              const agreed = yield* db
                .update(oauthConsents)
                .set({ updatedAt: now })
                .where(
                  and(
                    eq(oauthConsents.clientId, token.clientId),
                    eq(oauthConsents.userId, userId)
                  )
                )
                .returning({ id: oauthConsents.id });

              if (agreed.length === 0) {
                yield* deleteTokens(assistantId);

                return;
              }

              yield* db
                .insert(assistants)
                .values({ ...token, connectedAt: now, id: assistantId });

              yield* audit
                .record(
                  events["assistant.connected"].make({ assistantId, userId })
                )
                .pipe(Effect.provideService(Actor, userId));
            })
          );
        }),

        disconnect: Effect.fn("Assistants.disconnect")((userId, assistantId) =>
          db.transaction(
            Effect.gen(function* () {
              const isConnection = and(
                eq(assistants.id, assistantId),
                eq(assistants.userId, userId)
              );

              const [connection] = yield* db
                .select({ clientId: assistants.clientId })
                .from(assistants)
                .where(isConnection);

              if (connection === undefined) {
                return yield* new AssistantNotFound({ assistantId });
              }

              yield* db
                .delete(oauthConsents)
                .where(
                  and(
                    eq(oauthConsents.clientId, connection.clientId),
                    eq(oauthConsents.userId, userId)
                  )
                );

              const deleted = yield* db
                .delete(assistants)
                .where(isConnection)
                .returning({ id: assistants.id });

              if (deleted.length === 0) {
                return yield* new AssistantNotFound({ assistantId });
              }

              yield* deleteTokens(assistantId);

              return yield* audit.record(
                events["assistant.disconnected"].make({ assistantId, userId })
              );
            })
          )
        ),

        disconnectAll: Effect.fn("Assistants.disconnectAll")((userId) =>
          db.transaction(
            Effect.forEach(
              [oauthConsents, assistants, ...tokenTables],
              (table) => db.delete(table).where(eq(table.userId, userId)),
              { concurrency: 1, discard: true }
            )
          )
        ),
      });
    })
  ).pipe(Layer.provide([AuthTables.layer, Secrets.layer]));
}
