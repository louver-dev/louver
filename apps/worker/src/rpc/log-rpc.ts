import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as RpcMiddleware from "effect/rpc/RpcMiddleware";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Struct from "effect/Struct";
import { EvlogLogger, set, withLogger } from "evlog/effect";

import { idsIn } from "./ids-in.ts";
import { trackInRequest } from "./request-calls.ts";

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

const FirstChunk = Context.Reference<Effect.Effect<void>>(
  "@louver/worker/rpc/log-rpc/FirstChunk",
  { defaultValue: () => Effect.void }
);

/** Lets `LogRpcLayer` log a stream when it sends its first elements, because the log entry of the request is complete when the response starts. */
export const LogFirstChunk = RpcServer.Protocol.pipe(
  Effect.map((protocol) =>
    RpcServer.Protocol.of({
      ...protocol,
      send: (clientId, response, transferables) => {
        const send = protocol.send(clientId, response, transferables);

        return Predicate.isTagged(response, "Chunk")
          ? Effect.flatten(FirstChunk).pipe(Effect.andThen(send))
          : send;
      },
    })
  ),
  Layer.effect(RpcServer.Protocol)
);

const logOnItsOwn = Effect.fnUntraced(function* (
  message: Effect.Effect<void>,
  name: string
) {
  const fields = yield* Effect.serviceOption(EvlogLogger).pipe(
    Effect.map(
      Option.match({
        onNone: () => ({}),
        onSome: (entry) =>
          Struct.pick(entry.getContext(), ["requestId", "user"]),
      })
    )
  );

  yield* withLogger(name, { fields })(message);
});

/** Adds each call to the log entry of the request: its name, outcome and duration, and the ids of what it is about. If a stream crashes after its first elements, it gets a log entry of its own, with the same `requestId` and user. */
export const LogRpcLayer = Layer.succeed(
  LogRpc,
  Effect.fnUntraced(
    function* (handler, { payload, rpc }) {
      const ids = idsIn(payload);
      const startedAt = yield* Clock.monotonicTimeNanos;
      const isLogged = yield* Ref.make(false);

      const logOnce = Effect.fnUntraced(function* (
        outcome: Readonly<Record<string, string>>
      ) {
        if (yield* Ref.getAndSet(isLogged, true)) {
          return false;
        }

        const endedAt = yield* Clock.monotonicTimeNanos;
        const elapsed = Duration.nanos(endedAt - startedAt);
        const durationMs = Math.round(Duration.toMillis(elapsed));

        yield* set({
          rpcs: [{ ...ids, ...outcome, durationMs, name: rpc._tag }],
        });

        return true;
      });

      const logStream = Effect.asVoid(logOnce({ outcome: "streaming" }));

      return yield* handler.pipe(
        Effect.provideService(FirstChunk, logStream),
        Effect.onExit(
          Effect.fnUntraced(function* (exit) {
            const isInRequest = yield* exit.pipe(outcomeOf, logOnce);

            if (Exit.isFailure(exit) && Cause.hasDies(exit.cause)) {
              const logDefect = Effect.logError("The call failed", exit.cause);

              yield* isInRequest ? logDefect : logOnItsOwn(logDefect, rpc._tag);
            }
          })
        )
      );
    },
    (call) => trackInRequest(call)
  )
);
