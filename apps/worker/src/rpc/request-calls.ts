import { Context, Effect, Exit, Fiber, FiberSet, Option, Schema } from "effect";
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
  HttpStatus,
} from "effect/http";

class RequestCalls extends Context.Service<RequestCalls, FiberSet.FiberSet>()(
  "@louver/worker/rpc/request-calls/RequestCalls"
) {}

const maxCalls = 100;

const decodeMessage = Schema.decodeOption(
  Schema.fromJsonString(Schema.Struct({ _tag: Schema.String }))
);

const tooManyCalls = HttpServerResponse.text(
  `Send at most ${maxCalls} calls in one request.`,
  { status: HttpStatus.fromLiteral("PayloadTooLarge") }
);

const notMessages = HttpServerResponse.text(
  "Send one JSON message per line, and end each line with a line break.",
  { status: HttpStatus.fromLiteral("BadRequest") }
);

/** Refuses a request that has more than 100 calls or a line that is not a message. Sends the response when all calls of the request are done, so that the log entry of the request contains them. */
export const AwaitRequestCalls = HttpRouter.middleware((handler) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const body = yield* request.text;
    const lines = body.trim().split("\n");

    if (lines.length > maxCalls) {
      return tooManyCalls;
    }

    if (
      !body.slice(body.trimEnd().length).includes("\n") ||
      lines.some((line) => Option.isNone(decodeMessage(line)))
    ) {
      return notMessages;
    }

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
