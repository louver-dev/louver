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

import { OuterCall, inOpenTransaction, noTransaction } from "./outer-call.ts";
import { callBetterAuth } from "./request-context.ts";

const savesForSession = (path: string) =>
  path === "/change-password" || Str.startsWith("/two-factor/")(path);

const sessionEnded = () =>
  new APIError("UNAUTHORIZED", {
    message: "The session ended in the meantime",
  });

/**
 * Puts everything that one request of a signed-in browser saves into one transaction. Better Auth
 * reads the session and checks the password first, and saves with several writes later. `begin`
 * prepares the transaction, and the first write opens it with the check that the session still
 * exists. So nobody waits while Better Auth checks the password, and a request whose session ended
 * saves nothing. `end` runs the last effect of the request as a part of the transaction, and then
 * saves everything, or nothing if Better Auth refused the request or the effect failed. It must run
 * outside the transaction. If the call ends without it, for example after an error or during a
 * shutdown, nothing is saved.
 */
export const sessionTransactions = Effect.gen(function* () {
  const db = yield* Database;
  const requireSession = yield* sessionCheck;

  const open = Effect.fnUntraced(function* (token: string, scope: Scope.Scope) {
    const opened = yield* Deferred.make<Context.Context<never>>();
    const isDone = yield* Deferred.make<undefined>();

    const running = yield* requireSession(token).pipe(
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
    const session = savesForSession(request.path)
      ? yield* callBetterAuth(() => getSessionFromCtx(request))
      : undefined;

    if (Predicate.isNullish(session)) {
      return;
    }

    const { scope, transaction } = yield* OuterCall;

    const isStarted = yield* Ref.make(false);

    const opening = yield* open(session.session.token, scope).pipe(
      Effect.cached
    );

    const opened = Ref.get(isStarted).pipe(
      Effect.flatMap((hasStarted) =>
        hasStarted ? Effect.option(opening) : Effect.succeedNone
      )
    );

    yield* Ref.set(transaction, {
      join: Ref.set(isStarted, true).pipe(
        Effect.andThen(opening),
        Effect.map(({ joined }) => joined)
      ),
      end: (isSaved) =>
        Effect.flatMap(
          opened,
          Option.match({
            onNone: () => Effect.void,
            onSome: ({ commit, rollback }) => (isSaved ? commit : rollback),
          })
        ),
      joined: Effect.map(
        opened,
        Option.match({
          onNone: () => Context.empty(),
          onSome: ({ joined }) => joined,
        })
      ),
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

    yield* ended.end(!isRefused && Exit.isSuccess(followed));

    return yield* followed;
  });

  return { begin, end };
});
