import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { ReadWholeBody } from "#worker/http/unread-body.ts";

const app = Layer.merge(
  ReadWholeBody,
  HttpRouter.add("POST", "/", HttpServerResponse.text("too long"))
);

const startSending = Effect.gen(function* () {
  const answer = yield* HttpRouter.toHttpEffect(app);
  const isAsked = yield* Deferred.make();
  const isOver = yield* Deferred.make();

  const end = Deferred.succeed(isAsked, undefined).pipe(
    Effect.andThen(Deferred.await(isOver)),
    Stream.fromEffectDrain
  );

  const body = yield* Stream.make(new Uint8Array(1)).pipe(
    Stream.concat(end),
    Stream.toReadableStreamEffect()
  );

  const init = { body, duplex: "half", method: "POST" };
  const request = new Request("http://localhost/", init);

  const answering = yield* answer.pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(request)
    ),
    Effect.forkChild
  );

  yield* Deferred.await(isAsked);

  return { answering, sendEnd: Deferred.succeed(isOver, undefined) };
});

describe("the answer to a request whose body nobody needs", () => {
  it.effect("waits for the end of the body", () =>
    Effect.gen(function* () {
      const { answering, sendEnd } = yield* startSending;

      yield* TestClock.adjust("9 seconds");

      assert.isUndefined(answering.pollUnsafe());

      yield* sendEnd;

      const { status } = yield* Fiber.join(answering);

      assert.strictEqual(status, 200);
    })
  );

  it.effect("waits for at most 10 seconds", () =>
    Effect.gen(function* () {
      const { answering } = yield* startSending;

      yield* TestClock.adjust("10 seconds");

      const { status } = yield* Fiber.join(answering);

      assert.strictEqual(status, 200);
    })
  );
});
