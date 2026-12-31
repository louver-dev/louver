import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import { LimitSilence } from "#dashboard/api/answer-limit.ts";
import { LiveClient } from "#dashboard/api/services/live-client.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { kiosk, production } from "#test/setup/kiosk.ts";
import { beta } from "#test/setup/louver/segments/known.ts";

const slowly = (pieces: number) =>
  Stream.make("piece").pipe(
    Stream.repeat(Schedule.spaced("30 seconds")),
    Stream.take(pieces),
    Stream.encodeText
  );

const clientFor = (
  answer: Effect.Effect<HttpServerResponse.HttpServerResponse>
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.makeWith<
      HttpClientError.HttpClientError,
      never,
      HttpClientError.HttpClientError,
      never
    >(
      Effect.flatMap((request) =>
        Effect.map(answer, (response) =>
          HttpServerResponse.toClientResponse(response, { request })
        )
      ),
      Effect.succeed
    )
  );

const limitedFor = (answer: Parameters<typeof clientFor>[0]) =>
  LimitSilence.pipe(Layer.provide(clientFor(answer)));

const read = HttpClient.get("/list").pipe(
  Effect.flatMap(({ stream }) => Stream.runCollect(stream)),
  Effect.forkScoped
);

describe("the limit for a call", () => {
  it.effect("gives a large segment the time to arrive", () =>
    Effect.gen(function* () {
      const client = yield* LouverClient;

      const saving = yield* client["segments.saveConfig"]({
        config: {
          excluded: [],
          included: [{ keys: [Str.repeat("a", 960_000)], kind: "user" }],
          rules: [],
        },
        environmentId: production.id,
        expectedRevision: 0,
        projectId: kiosk.id,
        segmentId: beta.id,
      }).pipe(Effect.flip, Effect.forkScoped);

      yield* TestClock.adjust("89 seconds");

      assert.isUndefined(saving.pollUnsafe());

      yield* TestClock.adjust("1 second");

      const { _tag } = yield* Fiber.join(saving);

      assert.strictEqual(_tag, "RpcClientError");
    }).pipe(
      Effect.provide(
        LouverClient.layer.pipe(Layer.provide(clientFor(Effect.never)))
      )
    )
  );
});

describe("the limit for silence", () => {
  it.effect("lets a long answer arrive as long as pieces come", () =>
    Effect.gen(function* () {
      const reading = yield* read;

      yield* TestClock.adjust("2 minutes");

      const pieces = yield* Fiber.join(reading);

      assert.lengthOf(pieces, 5);
    }).pipe(
      Effect.provide(
        limitedFor(slowly(5).pipe(HttpServerResponse.stream, Effect.succeed))
      )
    )
  );

  it.effect.each([
    {
      answer: slowly(1).pipe(
        Stream.concat(Stream.never),
        HttpServerResponse.stream,
        Effect.succeed
      ),
      silence: "after the first piece",
    },
    { answer: Effect.never, silence: "from the start" },
  ])("fails when the server is silent $silence", ({ answer }) =>
    Effect.gen(function* () {
      const reading = yield* Effect.map(read, Fiber.join);

      yield* TestClock.adjust("35 seconds");

      const { reason } = yield* Effect.flip(reading);

      assert.strictEqual(reason._tag, "TransportError");
    }).pipe(Effect.provide(limitedFor(answer)))
  );

  it.effect("holds for the live connection next to the other calls", () => {
    const requests = Ref.makeUnsafe(0);

    const silent = Ref.update(requests, Num.increment).pipe(
      Effect.andThen(Effect.never)
    );

    return Effect.gen(function* () {
      const { followVersion } = yield* LiveClient;

      yield* followVersion({ projectId: kiosk.id }).pipe(
        Stream.runDrain,
        Effect.forkScoped
      );

      yield* TestClock.adjust("20 seconds");

      const early = yield* Ref.get(requests);

      yield* TestClock.adjust("20 seconds");

      const later = yield* Ref.get(requests);

      assert.deepStrictEqual([early, later], [1, 2]);
    }).pipe(
      Effect.provide(
        LiveClient.layer.pipe(
          Layer.provideMerge(LouverClient.layer),
          Layer.provide(clientFor(silent))
        )
      )
    );
  });
});
