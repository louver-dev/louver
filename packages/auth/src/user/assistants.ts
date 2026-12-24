import type { AssistantSchema } from "@louver/contracts/user/assistant";
import {
  AssistantIdSchema,
  AssistantNotFound,
} from "@louver/contracts/user/assistant";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Audit, events } from "@louver/server/audit";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "../auth-tables.ts";

type Assistant = typeof AssistantSchema.Type;

/** Manages the assistants that a user connected with OAuth. */
export class Assistants extends Context.Service<
  Assistants,
  {
    /** The assistants that can still act as the user, oldest first. */
    readonly list: (userId: UserId) => Effect.Effect<readonly Assistant[]>;
    /** Ends the access of an assistant at once. To connect again, it must ask the user. */
    readonly disconnect: (
      userId: UserId,
      id: Assistant["id"]
    ) => Effect.Effect<void, AssistantNotFound>;
  }
>()("@louver/auth/user/assistants") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;

      const {
        oauthAccessTokens,
        oauthClients,
        oauthConsents,
        oauthRefreshTokens,
      } = yield* AuthTables;

      const { authorizationCodeId, createdAt } = oauthAccessTokens;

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

          const refreshable = db
            .select({ id: oauthRefreshTokens.authorizationCodeId })
            .from(oauthRefreshTokens)
            .where(isLive(oauthRefreshTokens));

          const usable = db
            .select({ id: authorizationCodeId })
            .from(oauthAccessTokens)
            .where(isLive(oauthAccessTokens));

          const connectedAt = sql`min(${createdAt})`.mapWith(createdAt);

          const rows = yield* db
            .select({
              connectedAt,
              clientId: oauthClients.clientId,
              id: authorizationCodeId,
              lastSeenAt: sql`max(${createdAt})`.mapWith(createdAt),
              name: oauthClients.name,
            })
            .from(oauthAccessTokens)
            .innerJoin(
              oauthClients,
              eq(oauthClients.clientId, oauthAccessTokens.clientId)
            )
            .where(
              or(
                inArray(authorizationCodeId, refreshable),
                inArray(authorizationCodeId, usable)
              )
            )
            .groupBy(
              authorizationCodeId,
              oauthClients.clientId,
              oauthClients.name
            )
            .orderBy(connectedAt, authorizationCodeId)
            .pipe(Effect.orDie);

          return Arr.map(rows, ({ clientId, id, name, ...row }) => {
            const { host } = new URL(clientId);

            return {
              ...row,
              id: AssistantIdSchema.make(id),
              name: name ?? host,
              website: host,
            };
          });
        }),

        disconnect: Effect.fn("Assistants.disconnect")((userId, assistantId) =>
          db.transaction(
            Effect.gen(function* () {
              const deleteTokens = (
                table: typeof oauthAccessTokens | typeof oauthRefreshTokens
              ) =>
                db
                  .delete(table)
                  .where(
                    and(
                      eq(table.authorizationCodeId, assistantId),
                      eq(table.userId, userId)
                    )
                  )
                  .returning({ clientId: table.clientId })
                  .pipe(Effect.orDie);

              const deleted = [
                ...(yield* deleteTokens(oauthAccessTokens)),
                ...(yield* deleteTokens(oauthRefreshTokens)),
              ];

              const [token] = deleted;

              if (token === undefined) {
                return yield* new AssistantNotFound({ assistantId });
              }

              yield* db
                .delete(oauthConsents)
                .where(
                  and(
                    eq(oauthConsents.clientId, token.clientId),
                    eq(oauthConsents.userId, userId)
                  )
                )
                .pipe(Effect.orDie);

              return yield* audit.record(
                events["assistant.disconnected"].make({ assistantId, userId })
              );
            })
          )
        ),
      });
    })
  ).pipe(Layer.provide(AuthTables.layer));
}
