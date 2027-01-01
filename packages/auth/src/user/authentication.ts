import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import type { UserId, UserSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import type { ProjectRoles } from "@louver/server/access";
import { Secrets } from "@louver/server/secrets";
import { and, eq, gt, isNull, like, or } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { AuthTables } from "#auth/auth-tables.ts";

import { assistantScope } from "./assistants.ts";
import { tokenLifetime } from "./max-token-lifetime.ts";
import { Users } from "./users.ts";
import { userColumns } from "./writes.ts";

const bearer = /^bearer +(?<secret>\S+)$/iu;

const makeRolesWithin = Effect.gen(function* () {
  const db = yield* Database;
  const { rolesOf } = yield* Users;
  const { projects } = db.tables;

  const adminEverywhere: Effect.Effect<ProjectRoles> = db
    .select({ id: projects.id })
    .from(projects)
    .pipe(
      Effect.map(
        (rows) => new Map(Arr.map(rows, ({ id }) => [id, "admin" as const]))
      ),
      Effect.orDie
    );

  return Effect.fnUntraced(function* (
    { projects: chosen, readOnly }: AccessLimits,
    userId: UserId
  ) {
    const roles = yield* rolesOf(userId);

    if (chosen === "all" && !readOnly) {
      return roles;
    }

    const known = roles === "everything" ? yield* adminEverywhere : roles;

    const usable = Arr.filter(
      [...known],
      ([id]) => chosen === "all" || Arr.contains(chosen, id)
    );

    return new Map(
      Arr.map(usable, ([id, role]) => [id, readOnly ? "viewer" : role])
    );
  });
});

/** Finds the user of a token. The token is a personal access token, or one that an assistant got with OAuth. */
export class Authentication extends Context.Service<
  Authentication,
  {
    /** Reads the token from the `Authorization: Bearer <secret>` header. `roles` finds what the token can do now: the current roles of the user, within the current limits of the token. It finds no role if the token is no longer valid. */
    readonly authenticate: (headers: Headers.Headers) => Effect.Effect<
      {
        readonly roles: Effect.Effect<"everything" | ProjectRoles>;
        readonly user: typeof UserSchema.Type;
      },
      Unauthorized
    >;
  }
>()("@louver/auth/user/authentication") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { hash } = yield* Secrets;
      const { cutoff } = yield* tokenLifetime;
      const rolesWithin = yield* makeRolesWithin;

      const { accessTokens, assistants, oauthAccessTokens, users } =
        yield* AuthTables;

      const personalToken = (secretHash: string, now: Date) =>
        db
          .select({ limits: accessTokens.limits, userId: accessTokens.userId })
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

      const tokenOfAssistant = (secretHash: string, now: Date) =>
        db
          .select({ limits: assistants.limits, userId: assistants.userId })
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

      const find = Effect.fnUntraced(function* (secretHash: string) {
        const now = yield* DateTime.nowAsDate;

        const access = personalToken(secretHash, now)
          .unionAll(tokenOfAssistant(secretHash, now))
          .as("access");

        const rows = yield* db
          .select({ limits: access.limits, user: userColumns({ users }) })
          .from(access)
          .innerJoin(users, eq(users.id, access.userId))
          .pipe(Effect.orDie);

        return Arr.head(rows);
      });

      const rolesOfToken = (secretHash: string) =>
        Effect.flatMap(
          find(secretHash),
          Option.match({
            onNone: () => Effect.succeed(new Map<never, never>()),
            onSome: ({ limits, user }) => rolesWithin(limits, user.id),
          })
        );

      return Authentication.of({
        authenticate: Effect.fn("Authentication.authenticate")(function* ({
          authorization = "",
        }: Headers.Headers) {
          const secret = bearer.exec(authorization)?.groups?.["secret"];

          if (secret === undefined) {
            return yield* new Unauthorized();
          }

          const secretHash = yield* hash(secret);
          const found = yield* find(secretHash);

          return Option.isNone(found)
            ? yield* new Unauthorized()
            : { roles: rolesOfToken(secretHash), user: found.value.user };
        }),
      });
    })
  ).pipe(Layer.provide([AuthTables.layer, Secrets.layer, Users.layer]));
}
