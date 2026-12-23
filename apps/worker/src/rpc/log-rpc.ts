import { Cause, Clock, Duration, Effect, Exit, Layer } from "effect";
import { RpcMiddleware } from "effect/rpc";
import type { RpcServer } from "effect/rpc";
import { set } from "evlog/effect";

import { trackInRequest } from "#worker/rpc/request-calls.ts";

const outcomeOf = (exit: Exit.Exit<unknown, unknown>) => {
  if (Exit.isSuccess(exit)) {
    return { outcome: "success" };
  }

  if (Cause.hasDies(exit.cause)) {
    return { outcome: "defect" };
  }

  const [error] = Cause.prettyErrors(exit.cause);

  return error === undefined || Cause.hasInterruptsOnly(exit.cause)
    ? { outcome: "interrupted" }
    : { failure: error.name, outcome: "failure" };
};

export const logInvalidRpc = ({ reason, request }: RpcServer.InvalidRequest) =>
  set({
    rpcs: [
      {
        failure: reason,
        name: reason === "UnknownTag" ? undefined : request.tag,
        outcome: "invalid",
      },
    ],
  });

export class LogRpc extends RpcMiddleware.Service<LogRpc>()(
  "@louver/worker/rpc/log-rpc/LogRpc"
) {}

/** Adds the name, the outcome, and the duration of each call to the log entry of the request. */
export const LogRpcLayer = Layer.succeed(
  LogRpc,
  Effect.fnUntraced(
    function* (handler, { rpc }) {
      const startedAt = yield* Clock.monotonicTimeNanos;

      return yield* Effect.onExit(handler, (exit) =>
        Effect.gen(function* () {
          const endedAt = yield* Clock.monotonicTimeNanos;
          const elapsed = Duration.nanos(endedAt - startedAt);
          const durationMs = Math.round(Duration.toMillis(elapsed));

          yield* set({
            rpcs: [{ ...outcomeOf(exit), durationMs, name: rpc._tag }],
          });

          if (Exit.isFailure(exit) && Cause.hasDies(exit.cause)) {
            yield* Effect.logError("The call failed", exit.cause);
          }
        })
      );
    },
    (call) => trackInRequest(call)
  )
);
