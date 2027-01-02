import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

/**
 * Why a page cannot show. With `connection` the server did not answer, with `server` it said that
 * it has an error, and with `busy` that it got too many attempts. `unknown` is every other error, also a page that crashed.
 */
export const ProblemSchema = Schema.Literals([
  "busy",
  "connection",
  "server",
  "unknown",
]);

/** What a page knows about its data. */
export const LoadStatusSchema = Schema.Literals([
  ...ProblemSchema.literals,
  "loading",
  "ready",
]);

/** A result of a query, whose errors have a tag. */
export type QueryResult = AsyncResult.AsyncResult<
  unknown,
  { readonly _tag: string }
>;

const isRpcError = Schema.is(UiRpc.UiRpcError);

const problemOf = (error: { readonly _tag: string }) =>
  Match.value(isRpcError(error) ? error.kind : error._tag).pipe(
    Match.whenOr("TransportError", "Unreachable", () => "connection" as const),
    Match.whenOr("ServerBroken", "StatusCodeError", () => "server" as const),
    Match.when("TooManyAttempts", () => "busy" as const),
    Match.orElse(() => "unknown" as const)
  );

const statusOfCause = (cause: Cause.Cause<{ readonly _tag: string }>) =>
  Cause.findErrorOption(cause).pipe(
    Option.match({
      onNone: () => "unknown" as const,
      onSome: (error) =>
        Predicate.isTagged(error, "Unauthorized")
          ? "loading"
          : problemOf(error),
    })
  );

const statusOf = (result: QueryResult) => {
  if (result.pipe(AsyncResult.value, Option.isSome)) {
    return "ready";
  }

  return AsyncResult.isFailure(result) && !result.waiting
    ? statusOfCause(result.cause)
    : "loading";
};

/**
 * The status of a page that needs all these results. Data that is there stays `ready` when a later
 * request fails. A user without a session gets `loading`, because the sign-in is on its way.
 */
export const loadStatus = (...results: readonly QueryResult[]) => {
  const statuses = Arr.map(results, (result) => statusOf(result));

  return Fn.pipe(
    statuses,
    Arr.findFirst(Schema.is(ProblemSchema)),
    Option.getOrElse(() =>
      Arr.contains(statuses, "loading") ? "loading" : "ready"
    )
  );
};

/** A result as if nothing had loaded before it. So `loadStatus` says how the request that runs now, or that failed, goes. */
export const withoutValue = <E extends { readonly _tag: string }>(
  result: AsyncResult.AsyncResult<unknown, E>
) =>
  AsyncResult.isFailure(result)
    ? AsyncResult.failure<never, E>(result.cause, {
        waiting: result.waiting,
      })
    : AsyncResult.initial(true);

/** The command `name` that loads these queries again, for a retry. */
export const loadAgain = (
  name: `${string}/${string}`,
  ...queries: readonly Query.Target[]
) =>
  Command.make(name, {}, () =>
    Query.invalidate(...queries).pipe(Effect.as(Component.noop))
  );
