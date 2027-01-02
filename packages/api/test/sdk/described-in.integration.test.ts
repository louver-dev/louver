import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { describedIn } from "#api/sdk/described-in.ts";

const App = HttpRouter.serve(
  HttpRouter.add(
    "POST",
    "/",
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const problems = yield* describedIn(request, () => Effect.void);

      return problems.pipe(Stream.encodeText, HttpServerResponse.stream);
    })
  ),
  { disableListenLog: true, disableLogger: true }
).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

it.effect(
  "an app whose description never ends gets an answer on the same connection",
  () =>
    Effect.gen(function* () {
      const body = Stream.make('{"user":').pipe(
        Stream.concat(Stream.never),
        Stream.encodeText
      );

      const answer = HttpClientRequest.post("/").pipe(
        HttpClientRequest.bodyStream(body),
        HttpClient.execute,
        Effect.flatMap(({ text }) => text)
      );

      const problem = yield* Effect.raceFirst(
        answer,
        TestClock.adjust("1 second").pipe(
          Effect.andThen(TestClock.withLive(Effect.sleep("2 millis"))),
          Effect.forever
        )
      );

      assert.include(problem, "in 10 seconds");
    }).pipe(Effect.provide(App))
);
