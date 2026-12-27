import type { GenericEndpointContext } from "better-auth";
import { APIError, getSessionFromCtx } from "better-auth/api";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Str from "effect/String";

import { claim, release } from "./claims.ts";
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

  return Option.map(Option.fromNullishOr(pending), ({ value }) => value);
});

const turns = new WeakMap<Request, string>();

const startFor = Effect.fnUntraced(function* (
  request: Request,
  userId: string
) {
  const name = `two-factor:${userId}`;
  const isFree = yield* claim(name, "1 minute");

  return yield* isFree
    ? Effect.sync(() => {
        turns.set(request, name);
      })
    : Effect.fail(
        new APIError(
          "TOO_MANY_REQUESTS",
          { message: "Another request of this user is not finished" },
          { "X-Retry-After": "1" }
        )
      );
});

/**
 * Starts the turn of a request about two-factor authentication. It fails while another request of
 * the same user has a turn, until `endTurn`.
 *
 * Better Auth reads the count of wrong codes before it compares a code, so somebody who sends many
 * codes at the same time would otherwise get past the limit. A new key would also replace the key
 * that the user confirms at the same moment.
 */
export const startTurn = Effect.fn("startTurn")(function* (
  context: GenericEndpointContext
) {
  const { path, request } = context;

  const userId = Str.startsWith("/two-factor/")(path)
    ? yield* findUserId(context)
    : Option.none();

  return yield* request === undefined || Option.isNone(userId)
    ? Effect.void
    : startFor(request, userId.value);
});

/** Lets the next request of the user in, if this one had a turn. */
export const endTurn = Effect.fn("endTurn")(({
  request,
}: GenericEndpointContext) => {
  const name = request && turns.get(request);

  return Predicate.isUndefined(name) ? Effect.void : release(name);
});
