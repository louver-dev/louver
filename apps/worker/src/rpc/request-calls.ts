import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FiberSet from "effect/FiberSet";
import * as Fn from "effect/Function";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { set } from "evlog/effect";

class RequestCalls extends Context.Service<RequestCalls, FiberSet.FiberSet>()(
  "@louver/worker/rpc/request-calls/RequestCalls"
) {}

const decodeMessage = Schema.decodeOption(
  Schema.fromJsonString(Schema.Struct({ _tag: Schema.String }))
);

const notMessages = HttpServerResponse.text(
  "Send one JSON message per line, and end each line with a line break.",
  { status: HttpStatus.fromLiteral("BadRequest") }
);

/** Refuses a request that has more calls or a line that is not a message. */
export const limitCalls = (maxCalls: number) =>
  HttpRouter.middleware((handler) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const body = yield* request.text;
      const lines = Fn.pipe(body, Str.trim, Str.split("\n"));

      if (lines.length > maxCalls) {
        yield* set({ failure: "Too many calls" });

        return HttpServerResponse.text(
          `Send at most ${maxCalls} ${maxCalls === 1 ? "call" : "calls"} in one request.`,
          { status: HttpStatus.fromLiteral("PayloadTooLarge") }
        );
      }

      const isComplete = Fn.pipe(
        body,
        Str.slice(Str.trimEnd(body).length),
        Str.includes("\n")
      );

      if (
        !isComplete ||
        Arr.some(lines, (line) => Option.isNone(decodeMessage(line)))
      ) {
        yield* set({ failure: "The payload is not valid" });

        return notMessages;
      }

      return yield* handler;
    })
  ).layer;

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
        call.pipe(
          FiberSet.run(calls, { startImmediately: true }),
          Effect.flatMap((fiber) =>
            fiber.pipe(
              Fiber.join,
              Effect.onInterrupt(() => Fiber.interrupt(fiber))
            )
          )
        ),
    })
  );
