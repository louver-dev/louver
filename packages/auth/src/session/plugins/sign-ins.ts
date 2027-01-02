import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { twoFactor } from "better-auth/plugins/two-factor";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { requestRunner } from "#auth/session/request-context.ts";

const StartedSession = Schema.Struct({
  user: Schema.Struct({ id: UserIdSchema, name: Schema.String }),
});

const PasswordSignIn = Schema.Struct({
  context: Schema.Struct({ newSession: StartedSession }),
  path: Schema.Literal("/sign-in/email"),
});

const CodeSignIn = Schema.Struct({
  context: Schema.Struct({
    newSession: StartedSession,
    session: Schema.optional(Schema.Null),
  }),
  path: Schema.Literals([
    "/two-factor/verify-backup-code",
    "/two-factor/verify-totp",
  ]),
});

const isSignIn = Schema.is(Schema.Union([PasswordSignIn, CodeSignIn]));

const methods = {
  "/sign-in/email": "password",
  "/two-factor/verify-backup-code": "backupCode",
  "/two-factor/verify-totp": "appCode",
} as const;

/**
 * The Better Auth plugins that ask for a second factor and record each sign-in in the audit log and in the log.
 *
 * Better Auth starts a session after a correct password. If the user still needs a code,
 * `twoFactor` ends that session again, so the plugin that records comes after it. A browser that
 * turns on two-factor authentication also sends a code and gets a new session, but its user was
 * signed in before. A failed sign-in is not recorded, because a stranger could fill the log. Better
 * Auth can also refuse a sign-in after it started the session.
 */
export const signInPlugins = Effect.fnUntraced(function* (hostname: string) {
  const db = yield* Database;
  const audit = yield* Audit;
  const runPromise = yield* requestRunner();

  const recordSignIn = createAuthMiddleware((request) => {
    if (!isSignIn(request) || isAPIError(request.context.returned)) {
      return Promise.resolve();
    }

    const { context, path } = request;
    const user = Struct.pick(context.newSession.user, ["id", "name"]);
    const userId = user.id;

    return db
      .transaction(
        audit.record(
          events["user.signedIn"].make({ method: methods[path], userId })
        )
      )
      .pipe(
        Effect.provideService(Actor, userId),
        Effect.andThen(
          Effect.logInfo("Signed in").pipe(Effect.annotateLogs({ user }))
        ),
        runPromise
      );
  });

  const plugins: BetterAuthPlugin[] = [
    twoFactor({ issuer: `Louver (${hostname})` }),
    {
      hooks: { after: [{ handler: recordSignIn, matcher: Fn.constTrue }] },
      id: "louver-sign-ins",
    },
  ];

  return plugins;
});
