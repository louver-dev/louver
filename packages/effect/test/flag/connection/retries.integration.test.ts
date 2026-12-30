import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import {
  answering,
  connect,
  rulesetOfSize,
  unknownKey,
} from "#test/setup/remote-app.ts";
import { awaitValue, color } from "#test/setup/shop.ts";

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

const unavailable = HttpServerResponse.empty({
  status: HttpStatus.fromLiteral("ServiceUnavailable"),
});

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
    const pauses = yield* pausesBetweenRequests(unavailable, 240);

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

it.effect(
  "an app tries again about 15 minutes after each answer that is too large, and loads the rules when they are smaller",
  () =>
    Effect.gen(function* () {
      const clock = yield* Clock.Clock;
      const attempts = yield* Queue.unbounded<number>();

      const failures = yield* Queue.unbounded<{
        readonly at: number;
        readonly text: string;
      }>();

      const Failures = Logger.layer([
        Logger.make(({ message }) => {
          const text = String(message);

          if (/larger than 32 MiB|No connection/u.test(text)) {
            Queue.offerUnsafe(failures, {
              at: clock.currentTimeMillisUnsafe(),
              text,
            });
          }
        }),
      ]);

      const fetch = yield* FetchHttpClient.Fetch;

      const recordingFetch: typeof fetch = (input, init) => {
        Queue.offerUnsafe(attempts, clock.currentTimeMillisUnsafe());

        return fetch(input, init);
      };

      const answers =
        yield* Queue.unbounded<HttpServerResponse.HttpServerResponse>();

      yield* Queue.offerAll(answers, [
        rulesetOfSize(34),
        rulesetOfSize(34),
        unavailable,
        rulesetOfSize(34),
        rulesetOfSize(1),
      ]);

      const serverContext = yield* Queue.take(answers).pipe(
        answering,
        Layer.build
      );

      const start = yield* connect(unknownKey).pipe(
        Effect.provide([Layer.succeedContext(serverContext), Failures]),
        Effect.provideService(FetchHttpClient.Fetch, recordingFetch),
        Effect.forkScoped
      );

      yield* Queue.take(attempts);

      const nextAttempt = TestClock.adjust("30 seconds").pipe(
        Effect.andThen(Queue.poll(attempts)),
        Effect.repeat({ until: Option.isSome }),
        Effect.flatMap(Effect.fromOption)
      );

      const pauses = yield* Queue.take(failures).pipe(
        Effect.zipWith(nextAttempt, ({ at, text }, next) => ({
          isTooLarge: Str.includes("larger than")(text),
          minutes: (next - at) / 60_000,
        })),
        Effect.replicateEffect(4)
      );

      const flags = yield* Fiber.join(start);

      yield* awaitValue(flags.changes(color), "loaded");

      assert.deepStrictEqual(
        Arr.map(pauses, ({ isTooLarge }) => isTooLarge),
        [true, true, false, true]
      );

      for (const { isTooLarge, minutes } of pauses) {
        assert.isAtLeast(minutes, isTooLarge ? 12 : 0);

        assert.isAtMost(minutes, isTooLarge ? 18 : 0.5);
      }
    }).pipe(Effect.scoped)
);
