import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as UiRpc from "effect/ui/UiRpc";

import { LimitSilence } from "../../src/api/answer-limit.ts";
import { LiveClient } from "../../src/api/services/live-client.ts";
import { LouverClient } from "../../src/api/services/louver-client.ts";
import { project } from "../setup/live-page.ts";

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

  it.effect("holds for the live connection next to the other calls", () =>
    Effect.gen(function* () {
      const { follow } = yield* LiveClient;

      const following = yield* follow({ ...project, part: "flags" }).pipe(
        Stream.runDrain,
        Effect.flip,
        Effect.forkScoped
      );

      yield* TestClock.adjust("35 seconds");

      const reason = yield* Fiber.join(following);

      assert.deepStrictEqual(
        reason,
        new UiRpc.UiRpcError({ kind: "TransportError" })
      );
    }).pipe(
      Effect.provide(
        LiveClient.layer.pipe(
          Layer.provideMerge(LouverClient.layer),
          Layer.provide(clientFor(Effect.never))
        )
      )
    )
  );
});
