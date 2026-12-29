import { AsyncLocalStorage } from "node:async_hooks";

import { APIError } from "better-auth/api";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Option from "effect/Option";

const requests = new AsyncLocalStorage<{
  readonly context: Context.Context<never>;
  readonly signal: AbortSignal;
}>();

class OuterCall extends Context.Service<OuterCall, object>()(
  "@louver/auth/session/request-context/OuterCall"
) {}

const callIn = (context: Context.Context<never>) =>
  context.pipe(
    Context.getOption(OuterCall),
    Option.getOrElse(() => ({}))
  );

/** An object that stands for the call of Better Auth that runs now. A call inside another one, such as in a transaction, has the object of the outer one. */
export const currentCall = () =>
  callIn(requests.getStore()?.context ?? Context.empty());

/** Calls Better Auth. What Better Auth starts meanwhile with `inRequest` or `requestRunner` belongs to the trace and the logs of the caller. */
export const callBetterAuth = <A>(call: () => Promise<A>) =>
  Effect.contextWith((outer: Context.Context<never>) => {
    const context = Context.add(outer, OuterCall, callIn(outer));

    return Effect.promise((signal) => requests.run({ context, signal }, call));
  });

/** Adds the context of the request in which Better Auth starts the effect. */
export const inRequest = <A, E, R>(effect: Effect.Effect<A, E, R>) => {
  const context = requests.getStore()?.context ?? Context.empty();

  return Effect.updateContext(effect, (own: Context.Context<R>) =>
    Context.merge(own, context)
  );
};

/** Stops the effect when the server learns that the client of the request left. workerd reports a connection that was reset, but not one that was closed. Better Auth then ends the request like any refused one. */
export const untilClientLeaves = <A, E, R>(effect: Effect.Effect<A, E, R>) => {
  const signal = requests.getStore()?.signal;

  const clientLeft = Effect.callback<never, APIError>((resume) => {
    const refuse = () => {
      resume(Effect.fail(new APIError("BAD_REQUEST")));
    };

    if (signal?.aborted === true) {
      refuse();
    }

    signal?.addEventListener("abort", refuse, { once: true });

    return Effect.sync(() => {
      signal?.removeEventListener("abort", refuse);
    });
  });

  return Effect.raceFirst(effect, clientLeft);
};

/** Makes the function that runs an effect for Better Auth, as a part of the request that called Better Auth. */
export const requestRunner = <R = never>() =>
  Effect.map(
    FiberSet.makeRuntimePromise<R>(),
    (run) =>
      <A, E>(effect: Effect.Effect<A, E, R>) =>
        run(inRequest(effect))
  );
