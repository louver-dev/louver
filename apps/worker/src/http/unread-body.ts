import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Stream from "effect/Stream";

/** Reads the rest of the body of each request before the answer, for at most 10 seconds, and throws it away. Otherwise workerd can close the connection while the client still sends, and the client can get `EPIPE` instead of the answer. A body without a length that gets too long is not read to its end. If an answer is a stream, read the body before you return it, because the stream finds it empty. */
export const ReadWholeBody = HttpRouter.middleware(
  (handler) =>
    Effect.gen(function* () {
      const { stream } = yield* HttpServerRequest.HttpServerRequest;
      const answer = yield* Effect.exit(handler);

      yield* stream.pipe(
        Stream.runDrain,
        Effect.timeout("10 seconds"),
        Effect.ignoreCause
      );

      return yield* answer;
    }),
  { global: true }
);
