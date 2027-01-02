import type { GenericEndpointContext } from "better-auth";
import { APIError, getSessionFromCtx } from "better-auth/api";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Scope from "effect/Scope";
import * as Str from "effect/String";

import { claim, release } from "./claims.ts";
import { OuterCall } from "./outer-call.ts";
import { callBetterAuth } from "./request-context.ts";

const findUserId = Effect.fnUntraced(function* (
  request: GenericEndpointContext
) {
  const session = yield* callBetterAuth(() => getSessionFromCtx(request));

  if (Predicate.isNotNullish(session)) {
    return Option.some(session.user.id);
  }

  const { internalAdapter, secret } = request.context;
  const { name } = request.context.createAuthCookie("two_factor");

  const signIn = yield* callBetterAuth(() =>
    request.getSignedCookie(name, secret)
  );

  const pending = Str.isString(signIn)
    ? yield* callBetterAuth(() => internalAdapter.findVerificationValue(signIn))
    : undefined;

  const now = yield* DateTime.nowAsDate;

  return Option.fromNullishOr(pending).pipe(
    Option.filter(({ expiresAt }) => expiresAt > now),
    Option.map(({ value }) => value)
  );
});

const startFor = Effect.fnUntraced(function* (userId: string) {
  const name = `two-factor:${userId}`;
  const { scope } = yield* OuterCall;

  const isFree = yield* Effect.acquireRelease(
    claim(name, "1 minute"),
    (isTaken) => (isTaken ? release(name) : Effect.void)
  ).pipe(Effect.provideService(Scope.Scope, scope));

  return yield* isFree
    ? Effect.void
    : Effect.fail(
        new APIError(
          "TOO_MANY_REQUESTS",
          { message: "Another request of this user is not finished" },
          { "X-Retry-After": "1" }
        )
      );
});

/**
 * Starts the turn of a request about two-factor authentication. The turn lasts until the call of
 * Better Auth and its transaction end, and for at most a minute. Until then, the function fails for
 * other requests of the same user.
 *
 * Better Auth reads the count of wrong codes before it compares a code, so somebody who sends many
 * codes at the same time would otherwise get past the limit. A new key would also replace the key
 * that the user confirms at the same moment.
 */
export const startTurn = Effect.fn("startTurn")(function* (
  request: GenericEndpointContext
) {
  const userId = Str.startsWith("/two-factor/")(request.path)
    ? yield* findUserId(request)
    : Option.none();

  return yield* Option.match(userId, {
    onNone: () => Effect.void,
    onSome: startFor,
  });
});
