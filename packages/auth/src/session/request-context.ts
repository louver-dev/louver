import { AsyncLocalStorage } from "node:async_hooks";

import { APIError } from "better-auth/api";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FiberSet from "effect/FiberSet";
import * as Option from "effect/Option";

import { OuterCall, inCall, inOpenTransaction } from "./outer-call.ts";

const requests = new AsyncLocalStorage<{
  readonly context: Context.Context<never>;
  readonly signal: AbortSignal;
}>();

/** An object that stands for the call of Better Auth that runs now. A call inside another one, such as in a transaction, has the object of the outer one. */
export const currentCall = () =>
  Context.getOption(
    requests.getStore()?.context ?? Context.empty(),
    OuterCall
  ).pipe(Option.getOrElse(() => ({})));

/**
 * Calls Better Auth. What Better Auth starts meanwhile with `inRequest` or `requestRunner` belongs to
 * the trace and the logs of the caller. Better Auth cannot stop in the middle, so the call goes on
 * when the caller gets interrupted, and its transaction stays open until its end.
 */
export const callBetterAuth = <A>(call: () => Promise<A>) =>
  Effect.suspend(() => {
    const leaving = new AbortController();

    return Effect.contextWith((context: Context.Context<never>) =>
      Effect.promise(() =>
        requests.run({ context, signal: leaving.signal }, call)
      )
    ).pipe(
      inCall,
      Effect.forkDetach({ startImmediately: true }),
      Effect.flatMap(Fiber.join),
      Effect.onInterrupt(() =>
        Effect.sync(() => {
          leaving.abort();
        })
      )
    );
  });

/** Adds the context of the request in which Better Auth starts the effect. */
export const inRequest = <A, E, R>(effect: Effect.Effect<A, E, R>) => {
  const context = requests.getStore()?.context ?? Context.empty();

  return effect.pipe(inCall, (running) =>
    Effect.updateContext(
      running,
      (own: Context.Context<Exclude<R, OuterCall>>) =>
        Context.merge(own, context)
    )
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

/** Makes the function that runs an effect for Better Auth, as a part of the request that called Better Auth. The effect stays outside the transaction of the call. */
export const separateRunner = <R = never>() =>
  Effect.map(
    FiberSet.makeRuntimePromise<R>(),
    (run) =>
      <A, E>(effect: Effect.Effect<A, E, OuterCall | R>) =>
        run(inRequest(effect))
  );

/** Like `separateRunner`, but the effect belongs to the transaction of the call, if that is open. */
export const requestRunner = <R = never>() =>
  Effect.map(
    separateRunner<R>(),
    (run) =>
      <A, E>(effect: Effect.Effect<A, E, OuterCall | R>) =>
        run(inOpenTransaction(effect))
  );
