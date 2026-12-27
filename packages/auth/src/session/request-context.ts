import { AsyncLocalStorage } from "node:async_hooks";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";

const requestContext = new AsyncLocalStorage<Context.Context<never>>();

/** Calls Better Auth. What Better Auth starts meanwhile with `inRequest` or `requestRunner` belongs to the trace and the logs of the caller. */
export const callBetterAuth = <A>(call: () => Promise<A>) =>
  Effect.contextWith((context: Context.Context<never>) =>
    Effect.promise(() => requestContext.run(context, call))
  );

/** Adds the context of the request in which Better Auth starts the effect. */
export const inRequest = <A, E, R>(effect: Effect.Effect<A, E, R>) => {
  const context = requestContext.getStore() ?? Context.empty();

  return Effect.updateContext(effect, (own: Context.Context<R>) =>
    Context.merge(own, context)
  );
};

/** Makes the function that runs an effect for Better Auth, as a part of the request that called Better Auth. */
export const requestRunner = <R = never>() =>
  Effect.map(
    FiberSet.makeRuntimePromise<R>(),
    (run) =>
      <A, E>(effect: Effect.Effect<A, E, R>) =>
        run(inRequest(effect))
  );
