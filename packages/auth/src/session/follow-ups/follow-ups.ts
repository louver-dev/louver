import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import type { UserId } from "@louver/contracts/user/user";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import type { LouverDatabase } from "@louver/db/louver-database";
import { Actor } from "@louver/server/actor";
import { CallerSession } from "@louver/server/caller-session";
import { and, eq, ne } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { sessionCheck } from "#auth/session-check.ts";
import { cleanUp } from "#auth/session/clean-up.ts";
import { Agreed, codeIn, consentPath } from "#auth/session/consent.ts";
import { AccessTokens } from "#auth/user/access-tokens.ts";
import { Connections } from "#auth/user/connections.ts";
import { TwoFactor } from "#auth/user/two-factor.ts";
import { Users } from "#auth/user/users.ts";

import { SignIn, signInRecorder } from "./sign-ins.ts";

const TokensSent = Schema.Struct({
  body: Schema.Struct({
    code: Schema.optionalKey(Schema.String),
    grant_type: Schema.String,
  }),
  context: Schema.Struct({
    returned: Schema.Struct({ access_token: Schema.String }),
  }),
  path: Schema.Literal("/oauth2/token"),
});

const PasswordChanged = Schema.Struct({
  context: Schema.Struct({
    returned: Schema.Struct({
      token: Schema.NullOr(Schema.String),
      user: Schema.Struct({ id: UserIdSchema }),
    }),
    session: Schema.Struct({
      session: Schema.Struct({ token: Schema.String }),
    }),
  }),
  path: Schema.Literal("/change-password"),
});

const userOfSession = <S extends Schema.Constraint>(twoFactorEnabled: S) =>
  Schema.Struct({
    user: Schema.Struct({ id: UserIdSchema, twoFactorEnabled }),
  });

const TwoFactorTurnedOn = Schema.Struct({
  context: Schema.Struct({
    returned: Schema.Struct({ token: Schema.String }),
    session: userOfSession(Schema.Literal(false)),
  }),
  path: Schema.Literal("/two-factor/verify-totp"),
});

const ChangedWithTwoFactor = Schema.Struct({
  returned: Schema.Struct({ status: Schema.Literal(true) }),
  session: userOfSession(Schema.Literal(true)),
});

const TwoFactorTurnedOff = Schema.Struct({
  context: ChangedWithTwoFactor,
  path: Schema.Literal("/two-factor/disable"),
});

const backupCodesPath = "/two-factor/generate-backup-codes";

const BackupCodesRenewed = Schema.Struct({
  context: ChangedWithTwoFactor,
  path: Schema.Literal(backupCodesPath),
});

const Handled = Schema.Union([
  Agreed,
  BackupCodesRenewed,
  PasswordChanged,
  SignIn,
  TokensSent,
  TwoFactorTurnedOff,
  TwoFactorTurnedOn,
]);

type FollowedUp = typeof Handled.Type;

const isSignIn = Schema.is(SignIn);

/** Whether Louver has something to do after Better Auth answered the request. */
export const needsFollowUp = Schema.is(Handled);

/** What Louver does after Better Auth changed something. */
export class FollowUps extends Context.Service<
  FollowUps,
  {
    /** Ends everything that can act for the user without the new password. The session with `keptToken` stays. */
    readonly passwordChanged: (
      userId: UserId,
      keptToken?: string
    ) => Effect.Effect<void>;
    readonly run: (
      request: FollowedUp
    ) => Effect.Effect<void, Unauthorized, AuthTables | LouverDatabase>;
  }
>()("@louver/auth/session/follow-ups/follow-ups/FollowUps") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { sessions } = yield* AuthTables;
      const accessTokens = yield* AccessTokens;
      const connections = yield* Connections;
      const links = yield* PasswordLinks;
      const twoFactor = yield* TwoFactor;
      const checkSession = yield* sessionCheck;
      const recordSignIn = yield* signInRecorder;

      const passwordChanged = (userId: UserId, keptToken = "") =>
        db
          .transaction(
            Effect.all(
              [
                connections.end({ userId }),
                accessTokens.deleteAll(userId),
                links.revoke(userId),
                db
                  .delete(sessions)
                  .where(
                    and(
                      eq(sessions.userId, userId),
                      ne(sessions.token, keptToken)
                    )
                  ),
              ],
              { concurrency: 1, discard: true }
            )
          )
          .pipe(Effect.provideService(Actor, userId));

      const tokensSent = Effect.fnUntraced(function* ({
        code,
        grant_type: grantType,
      }: (typeof TokensSent.Type)["body"]) {
        if (grantType === "authorization_code" && code !== undefined) {
          yield* connections.start(code);
        }

        return yield* db.afterCommit(cleanUp);
      });

      const run = Effect.fnUntraced(function* (request: FollowedUp) {
        if (isSignIn(request)) {
          return yield* recordSignIn(request);
        }

        if (request.path === "/change-password") {
          const { returned, session } = request.context;

          return yield* passwordChanged(
            returned.user.id,
            returned.token ?? session.session.token
          );
        }

        if (request.path === consentPath) {
          const { body, context } = request;

          return yield* Option.match(codeIn(context.returned.url), {
            onNone: () => Effect.void,
            onSome: (code) =>
              connections
                .agree({
                  code,
                  clientId:
                    new URLSearchParams(body.oauth_query).get("client_id") ??
                    "",
                  limits: body.limits,
                  userId: context.session.user.id,
                })
                .pipe(
                  Effect.provideService(
                    CallerSession,
                    checkSession(context.session.session.token)
                  )
                ),
          });
        }

        if (request.path === backupCodesPath) {
          return yield* twoFactor.renewedBackupCodes(
            request.context.session.user.id
          );
        }

        if (request.path === "/oauth2/token") {
          return yield* tokensSent(request.body);
        }

        const { id: userId, twoFactorEnabled } = request.context.session.user;

        return yield* twoFactor.changed({
          enabled: !twoFactorEnabled,
          userId,
        });
      });

      return { passwordChanged, run };
    })
  ).pipe(
    Layer.provide([
      AccessTokens.layer,
      Connections.layer,
      TwoFactor.layer,
      Users.layer,
    ]),
    Layer.provideMerge(PasswordLinks.layer)
  );
}
