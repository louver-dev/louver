import type { AccessLimits } from "@louver/contracts/user/access-limits";
import type { AssistantSchema } from "@louver/contracts/user/assistant";
import {
  AssistantIdSchema,
  AssistantNotFound,
} from "@louver/contracts/user/assistant";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { requireSession } from "@louver/server/caller-session";
import { and, eq, gt, isNull, max } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";

import { Connections } from "./connections.ts";

/** An access token with this scope lets an assistant act as its user. */
export const assistantScope = "mcp";

type Assistant = typeof AssistantSchema.Type;

const withoutBidiControls = Str.replaceAll(/\p{Bidi_Control}/gu, "");

const isVisible = Schema.is(
  Schema.String.check(Schema.isPattern(/[\p{L}\p{N}\p{P}\p{S}]/u))
);

/** Manages the assistants that a user connected with OAuth. */
export class Assistants extends Context.Service<
  Assistants,
  {
    /** The assistants that can still act as the user, oldest first. */
    readonly list: (userId: UserId) => Effect.Effect<readonly Assistant[]>;
    /** Changes what an assistant can do. It works for the next request. */
    readonly limit: (
      userId: UserId,
      id: Assistant["id"],
      limits: AccessLimits
    ) => Effect.Effect<void, AssistantNotFound>;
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
      const connections = yield* Connections;

      const {
        assistants,
        oauthAccessTokens,
        oauthClients,
        oauthRefreshTokens,
      } = yield* AuthTables;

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
              limits: assistants.limits,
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
            ({ clientId, connectedAt, id, lastSeenAt, limits, name }) => {
              const { host } = new URL(clientId);

              return {
                connectedAt,
                limits,
                id: AssistantIdSchema.make(id),
                lastSeenAt: lastSeenAt ?? connectedAt,
                name: Option.fromNullOr(name).pipe(
                  Option.map(withoutBidiControls),
                  Option.filter(isVisible),
                  Option.getOrElse(() => host)
                ),
                website: host,
              };
            }
          );
        }),

        limit: (userId, assistantId, limits) =>
          connections.limit({ assistantId, userId }, limits),

        disconnect: Effect.fn("Assistants.disconnect")(
          (userId, assistantId) => {
            const notFound = () => new AssistantNotFound({ assistantId });

            return db.transaction(
              requireSession(notFound).pipe(
                Effect.andThen(connections.end({ assistantId, userId })),
                Effect.filterOrFail(Arr.isReadonlyArrayNonEmpty, notFound),
                Effect.asVoid
              )
            );
          }
        ),
      });
    })
  ).pipe(Layer.provide([AuthTables.layer, Connections.layer]));
}
