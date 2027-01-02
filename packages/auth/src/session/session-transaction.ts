import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import { Database } from "@louver/db/database";
import type { GenericEndpointContext } from "better-auth";
import { APIError, getSessionFromCtx } from "better-auth/api";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";
import * as Str from "effect/String";

import { sessionCheck } from "#auth/session-check.ts";

import type { CallTransaction } from "./outer-call.ts";
import { OuterCall, inOpenTransaction, noTransaction } from "./outer-call.ts";
import { callBetterAuth } from "./request-context.ts";

/** The path of a sign-in with a password. */
export const passwordSignIn = "/sign-in/email";

const linkPath = "/reset-password";
const tokenPath = "/oauth2/token";

const needsNoSession = (path: string) =>
  path === linkPath || path === passwordSignIn || path === tokenPath;

const savesTogether = (path: string) =>
  path === "/change-password" ||
  needsNoSession(path) ||
  Str.startsWith("/two-factor/")(path);

const opensTransaction = (
  path: string,
  { isWrite, table }: Parameters<CallTransaction["join"]>[0]
) =>
  path === tokenPath
    ? table === "verifications" || table === "oauthRefreshTokens"
    : isWrite;

const sessionEnded = () =>
  new APIError("UNAUTHORIZED", {
    message: "The session ended in the meantime",
  });

/**
 * Puts everything that one request about a password, a second factor or the tokens of an assistant
 * saves into one transaction. Better Auth reads the session and checks the password first, and saves
 * with several writes later. `begin` prepares the transaction, and for a password or a second factor
 * the first write opens it. So nobody waits while Better Auth checks or hashes the password. That is
 * why `disableCleanup` is on: Better Auth would otherwise delete expired links and codes before it
 * hashes the password. `DailyCleanUp` deletes them.
 *
 * The transaction of a signed-in browser starts with the check that the session still exists, so a
 * request whose session ended saves nothing. A browser without a session sends the code of a
 * sign-in. The code uses up the started sign-in and stores the session, and a new password deletes
 * both. Because that is one transaction, a new password comes before all of it or after all of it.
 * A link for a password works with and without a session. If saving fails, the link stays unused.
 * A sign-in with a password ignores the session that the browser had before.
 *
 * When an assistant asks for tokens, Better Auth may first fetch its description and its keys from
 * its website, and save the description. Nobody may wait for that, so the transaction opens only
 * when Better Auth looks up the code or the refresh token. If saving fails, both stay usable. A
 * refused request also ends the access that came from a code or a token that somebody sent twice, so
 * what it wrote stays.
 *
 * `end` runs the last effect of the request as a part of the transaction, and then commits. It must
 * run outside the transaction. It rolls back if the effect failed, or if Better Auth refused the
 * request. Only what a refused code or a refused request for tokens wrote stays, such as the count of
 * wrong codes. If the call ends without `end`, for example after an error or during a shutdown, nothing
 * is saved.
 */
export const sessionTransactions = Effect.gen(function* () {
  const db = yield* Database;
  const requireSession = yield* sessionCheck;

  const open = Effect.fnUntraced(function* (
    check: Effect.Effect<void, Unauthorized>,
    scope: Scope.Scope
  ) {
    const opened = yield* Deferred.make<Context.Context<never>>();
    const isDone = yield* Deferred.make<undefined>();

    const running = yield* check.pipe(
      Effect.mapError(sessionEnded),
      Effect.andThen(Effect.context()),
      Effect.tap((joined) => Deferred.succeed(opened, joined)),
      Effect.andThen(Deferred.await(isDone)),
      (queries) => db.transaction(queries),
      Effect.forkIn(scope)
    );

    const ended = Fiber.join(running);

    const joined = yield* Deferred.await(opened).pipe(
      Effect.raceFirst(ended.pipe(Effect.andThen(Effect.never)))
    );

    return {
      joined,
      commit: Deferred.succeed(isDone, undefined).pipe(Effect.andThen(ended)),
      rollback: Fiber.interrupt(running),
    };
  });

  const begin = Effect.fnUntraced(function* (request: GenericEndpointContext) {
    const { path } = request;

    if (!savesTogether(path)) {
      return;
    }

    const session = needsNoSession(path)
      ? undefined
      : yield* callBetterAuth(() => getSessionFromCtx(request));

    const check = Predicate.isNullish(session)
      ? Effect.void
      : requireSession(session.session.token);

    const { scope, transaction } = yield* OuterCall;

    const isStarted = yield* Ref.make(false);

    const opening = yield* open(check, scope).pipe(Effect.cached);

    const opened = Ref.get(isStarted).pipe(
      Effect.flatMap((hasStarted) =>
        hasStarted ? Effect.option(opening) : Effect.succeedNone
      )
    );

    const joined = Effect.map(
      opened,
      Option.match({
        onNone: () => Context.empty(),
        onSome: ({ joined: added }) => added,
      })
    );

    const join = Ref.set(isStarted, true).pipe(
      Effect.andThen(opening),
      Effect.map(({ joined: added }) => added)
    );

    yield* Ref.set(transaction, {
      joined,
      end: (isSaved) =>
        Effect.flatMap(
          opened,
          Option.match({
            onNone: () => Effect.void,
            onSome: ({ commit, rollback }) => (isSaved ? commit : rollback),
          })
        ),
      join: (queries) => (opensTransaction(path, queries) ? join : joined),
      savesRefused:
        path === tokenPath ||
        (!needsNoSession(path) && Predicate.isNullish(session)),
    });
  });

  const end = Effect.fnUntraced(function* <R>(
    isRefused: boolean,
    followUp: Effect.Effect<void, Unauthorized, R>
  ) {
    const { transaction } = yield* OuterCall;

    const followed = yield* followUp.pipe(
      Effect.mapError(sessionEnded),
      inOpenTransaction,
      Effect.exit
    );

    const ended = yield* Ref.getAndSet(transaction, noTransaction);

    yield* ended.end(
      Exit.isSuccess(followed) && (!isRefused || ended.savesRefused)
    );

    return yield* followed;
  });

  return { begin, end };
});
