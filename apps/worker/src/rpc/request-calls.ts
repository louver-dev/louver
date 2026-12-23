import { Context, Effect, Exit, Fiber, FiberSet, Option } from "effect";
import { HttpRouter } from "effect/http";

class RequestCalls extends Context.Service<RequestCalls, FiberSet.FiberSet>()(
  "@louver/worker/rpc/request-calls/RequestCalls"
) {}

/** Sends the response when all calls of the request are done, so that the log entry of the request contains them. */
export const AwaitRequestCalls = HttpRouter.middleware((handler) =>
  Effect.gen(function* () {
    const calls = yield* FiberSet.make();

    return yield* handler.pipe(
      Effect.provideService(RequestCalls, calls),
      Effect.onExit((exit) =>
        Exit.isFailure(exit)
          ? FiberSet.clear(calls)
          : FiberSet.awaitEmpty(calls)
      )
    );
  })
).layer;

export const trackInRequest = <A, E, R>(call: Effect.Effect<A, E, R>) =>
  Effect.flatMap(
    Effect.serviceOption(RequestCalls),
    Option.match({
      onNone: () => call,
      onSome: (calls) =>
        Effect.flatMap(
          FiberSet.run(calls, { startImmediately: true })(call),
          (fiber) =>
            Effect.onInterrupt(Fiber.join(fiber), () => Fiber.interrupt(fiber))
        ),
    })
  );
