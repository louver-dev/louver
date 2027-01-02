import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { passwordSignIn } from "#auth/session/session-transaction.ts";

const StartedSession = {
  newSession: Schema.Struct({
    user: Schema.Struct({ id: UserIdSchema, name: Schema.String }),
  }),
  returned: Schema.Struct({ token: Schema.String }),
};

const PasswordSignIn = Schema.Struct({
  context: Schema.Struct(StartedSession),
  path: Schema.Literal(passwordSignIn),
});

const CodeSignIn = Schema.Struct({
  context: Schema.Struct({
    ...StartedSession,
    session: Schema.optional(Schema.Null),
  }),
  path: Schema.Literals([
    "/two-factor/verify-backup-code",
    "/two-factor/verify-totp",
  ]),
});

/**
 * A request that signed a user in. A browser that turns on two-factor authentication also sends a
 * code and gets a new session, but its user was signed in before.
 */
export const SignIn = Schema.Union([PasswordSignIn, CodeSignIn]);

const methods = {
  [passwordSignIn]: "password",
  "/two-factor/verify-backup-code": "backupCode",
  "/two-factor/verify-totp": "appCode",
} as const;

/**
 * Makes the function that records a sign-in in the audit log, and in the log as soon as it is saved.
 * Run it in the transaction that stores the session. A failed sign-in is not recorded, because a
 * stranger could fill the log.
 */
export const signInRecorder = Effect.gen(function* () {
  const db = yield* Database;
  const audit = yield* Audit;

  return Effect.fnUntraced(function* ({ context, path }: typeof SignIn.Type) {
    const user = Struct.pick(context.newSession.user, ["id", "name"]);
    const userId = user.id;

    yield* audit
      .record(events["user.signedIn"].make({ method: methods[path], userId }))
      .pipe(Effect.provideService(Actor, userId));

    yield* db.afterCommit(
      Effect.logInfo("Signed in").pipe(Effect.annotateLogs({ user }))
    );
  });
});
