import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { answering, connect, unknownKey } from "../../setup/remote-app.ts";
import { color } from "../../setup/shop.ts";

const connectOnTestClock = Effect.fnUntraced(function* (
  answer: HttpServerResponse.HttpServerResponse
) {
  const requests = yield* Queue.unbounded<string>();

  const Server = Queue.offer(requests, "request").pipe(
    Effect.as(answer),
    answering
  );

  const serverContext = yield* Layer.build(Server);

  const start = yield* connect(unknownKey).pipe(
    Effect.provide(serverContext),
    Effect.forkScoped
  );

  yield* Queue.take(requests);

  return { requests, start };
});

const pausesBetweenRequests = Effect.fnUntraced(function* (
  answer: HttpServerResponse.HttpServerResponse,
  seconds: number
) {
  const { requests } = yield* connectOnTestClock(answer);

  const requestsAt = yield* TestClock.adjust("1 second").pipe(
    Effect.andThen(TestClock.withLive(Effect.sleep("5 millis"))),
    Effect.andThen(Queue.clear(requests)),
    Effect.zipWith(Clock.currentTimeMillis, (received, now) =>
      Arr.map(received, () => now / 1000)
    ),
    Effect.replicateEffect(seconds)
  );

  const times = Arr.flatten(requestsAt);

  return Arr.zipWith(
    times,
    Arr.prepend(times, 0),
    (second, previous) => second - previous
  );
}, Effect.scoped);

const silent = HttpServerResponse.stream(Stream.never, {
  contentType: "text/event-stream",
});

it.effect("an app waits 5 seconds for a server that never answers", () =>
  Effect.gen(function* () {
    const { start } = yield* connectOnTestClock(silent);

    yield* TestClock.adjust("4 seconds");

    const isWaiting = start.pollUnsafe() === undefined;

    yield* TestClock.adjust("1 second");

    const flags = yield* Fiber.join(start);

    assert.isTrue(isWaiting);

    const afterTimeout = yield* flags.get(color);

    assert.strictEqual(afterTimeout, "grey");
  }).pipe(Effect.scoped)
);

it.effect("the pauses between two attempts grow up to 30 seconds", () =>
  Effect.gen(function* () {
    const pauses = yield* pausesBetweenRequests(
      HttpServerResponse.empty({
        status: HttpStatus.fromLiteral("ServiceUnavailable"),
      }),
      240
    );

    assert.isAtMost(pauses[0] ?? Number.NaN, 2);

    assert.isAtLeast(pauses.at(-1) ?? Number.NaN, 19);

    assert.isTrue(Arr.every(pauses, (pause) => pause <= 31));
  })
);

it.effect.each([
  {
    answer: HttpServerResponse.stream(
      Stream.concat(
        Stream.make(new TextEncoder().encode(": keepalive\n\n")),
        Stream.never
      ),
      { contentType: "text/event-stream" }
    ),
    reason: "falls silent",
  },
  { answer: silent, reason: "never answers" },
])("a server that $reason counts as lost after 45 seconds", ({ answer }) =>
  Effect.gen(function* () {
    const [pause] = yield* pausesBetweenRequests(answer, 50);

    assert.isAtLeast(pause ?? Number.NaN, 45);
  })
);

it.effect.each([
  { answer: "data: not a ruleset", reason: "no ruleset" },
  {
    answer: `event: effect/http-api/stream/failure\ndata: [{"_tag":"Die","defect":"broken"}]`,
    reason: "a defect of the server",
  },
  {
    answer: `event: effect/http-api/stream/failure\ndata: [{"_tag":"Interrupt","fiberId":1}]`,
    reason: "an interrupted server",
  },
])("an answer counts as lost if it is $reason", ({ answer }) =>
  Effect.gen(function* () {
    const [pause] = yield* pausesBetweenRequests(
      HttpServerResponse.text(`${answer}\n\n`, {
        contentType: "text/event-stream",
      }),
      5
    );

    assert.isDefined(pause);
  })
);
