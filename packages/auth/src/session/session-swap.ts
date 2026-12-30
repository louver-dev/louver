import type { UserId } from "@louver/contracts/user/user";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import type { GenericEndpointContext } from "better-auth";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { AuthTables } from "#auth/auth-tables.ts";
import { TwoFactor } from "#auth/user/two-factor.ts";
import { Users } from "#auth/user/users.ts";

const SessionSwap = Schema.Struct({
  context: Schema.Struct({
    session: Schema.Struct({
      session: Schema.Struct({ token: Schema.String }),
      user: Schema.Struct({ id: UserIdSchema }),
    }),
  }),
  path: Schema.Literals(["/two-factor/disable", "/two-factor/verify-totp"]),
});

const isSessionSwap = Schema.is(SessionSwap);

/**
 * Makes the check for a new session that replaces an old one. A signed-in browser gets one when the
 * user turns two-factor authentication on or off. Better Auth reads the old session first and
 * stores the new one later. If something ended the old session in between, such as a new
 * password, the check deletes the new session and fails. It also leaves two-factor authentication
 * off, because the user would otherwise need a code that only the refused browser has.
 */
export const sessionSwapCheck = Effect.gen(function* () {
  const db = yield* Database;
  const { sessions, users } = yield* AuthTables;
  const { changed } = yield* TwoFactor;
  const { hold } = yield* Users;

  const settle = Effect.fnUntraced(function* ({
    newId,
    path,
    token,
    userId,
  }: {
    readonly newId: string;
    readonly path: (typeof SessionSwap.Type)["path"];
    readonly token: string;
    readonly userId: UserId;
  }) {
    yield* hold(userId);

    const isSignedIn =
      (yield* db.$count(sessions, eq(sessions.token, token))) > 0;

    if (!isSignedIn) {
      yield* db.delete(sessions).where(eq(sessions.id, newId));

      yield* db
        .update(users)
        .set({ twoFactorEnabled: false })
        .where(eq(users.id, userId));

      if (path === "/two-factor/disable") {
        yield* changed({ enabled: false, userId });
      }
    }

    return isSignedIn;
  });

  return (newId: string, request: GenericEndpointContext | null) => {
    if (!isSessionSwap(request)) {
      return Effect.void;
    }

    const { context, path } = request;
    const { session, user } = context.session;

    return settle({
      newId,
      path,
      token: session.token,
      userId: user.id,
    }).pipe(
      (work) => db.transaction(work),
      Effect.catchTag("UserNotFound", () => Effect.succeed(false)),
      Effect.orDie,
      Effect.flatMap((isSignedIn) =>
        isSignedIn
          ? Effect.void
          : Effect.fail(
              new APIError("UNAUTHORIZED", {
                message: "The session ended in the meantime",
              })
            )
      )
    );
  };
});
