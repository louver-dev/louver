import { NodeHttpServer } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import {
  Clock,
  Effect,
  Exit,
  Layer,
  Queue,
  Redacted,
  Scope,
  Stream,
} from "effect";
import {
  FetchHttpClient,
  HttpRouter,
  HttpServer,
  HttpServerResponse,
} from "effect/http";
import { TestClock } from "effect/testing";
import { Flags } from "louver";

import { Louver, createKey } from "./setup/server.ts";
import { awaitValue, color, createColor, turnOn } from "./setup/shop.ts";

const connect = Effect.fnUntraced(function* (sdkKey: Redacted.Redacted) {
  const url = yield* HttpServer.addressFormattedWith(Effect.succeed);

  return yield* Flags.pipe(
    Effect.provideContext(
      yield* Layer.build(Flags.layerRemote({ sdkKey, url }))
    )
  );
});

const makeCable = Effect.gen(function* () {
  const fetch = yield* FetchHttpClient.Fetch;
  const firstCable = yield* Scope.make();
  let signal = yield* Effect.abortSignal.pipe(Scope.provide(firstCable));

  const fetchThroughCable: typeof fetch = (input, init) =>
    fetch(input, { ...init, signal });

  return {
    fetchThroughCable,
    cut: Scope.close(firstCable, Exit.void),
    repair: Effect.map(Effect.abortSignal, (next) => {
      signal = next;
    }),
  };
});

it.live(
  "a remote app follows changes, and keeps its values without its key",
  () =>
    Effect.gen(function* () {
      const { deleteKey, sdkKey } = yield* createKey("server");
      const ref = yield* createColor({ clientSide: false });
      const flags = yield* connect(sdkKey);
      const atTheStart = yield* flags.get(color);

      yield* turnOn(ref);
      yield* awaitValue(flags.changes(color), "blue");
      yield* deleteKey;
      yield* Effect.sleep("300 millis");

      assert.strictEqual(atTheStart, "red");
      assert.strictEqual(yield* flags.get(color), "blue");
    }).pipe(Effect.scoped, Effect.provide(Louver))
);

it.live("a remote app gets what it missed while it had no connection", () =>
  Effect.gen(function* () {
    const { cut, fetchThroughCable, repair } = yield* makeCable;
    const { sdkKey } = yield* createKey("server");
    const ref = yield* createColor({ clientSide: false });

    const flags = yield* connect(sdkKey).pipe(
      Effect.provideService(FetchHttpClient.Fetch, fetchThroughCable)
    );

    yield* cut;
    yield* turnOn(ref);
    yield* Effect.sleep("300 millis");

    const whileCut = yield* flags.get(color);

    yield* repair;
    yield* awaitValue(flags.changes(color), "blue");

    assert.strictEqual(whileCut, "red");
  }).pipe(Effect.scoped, Effect.provide(Louver))
);

it.live("an app with a refused key starts at once, with its defaults", () =>
  Effect.gen(function* () {
    const flags = yield* connect(Redacted.make("louver_server_unknown")).pipe(
      Effect.timeout("2 seconds")
    );

    assert.strictEqual(yield* flags.get(color), "grey");
  }).pipe(Effect.scoped, Effect.provide(Louver))
);

it.live("an app starts with its defaults while Louver is down", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;

    assert.strictEqual(yield* flags.get(color), "grey");
  }).pipe(
    Effect.provide(
      Flags.layerRemote({
        sdkKey: Redacted.make("louver_server_unknown"),
        url: "http://127.0.0.1:9",
        waitAtMost: "100 millis",
      })
    )
  )
);

const secondsUntilReconnect = Effect.fnUntraced(function* (
  answer: HttpServerResponse.HttpServerResponse
) {
  const requests = yield* Queue.unbounded<string>();

  const Server = HttpRouter.serve(
    HttpRouter.add(
      "GET",
      "/louver/sdk/rulesets",
      Effect.as(Queue.offer(requests, "request"), answer)
    ),
    { disableListenLog: true, disableLogger: true }
  ).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

  yield* connect(Redacted.make("louver_server_any")).pipe(
    Effect.provide(yield* Layer.build(Server)),
    Effect.forkScoped
  );
  yield* Queue.take(requests);

  return yield* TestClock.adjust("1 second").pipe(
    Effect.andThen(TestClock.withLive(Effect.sleep("5 millis"))),
    Effect.andThen(Queue.size(requests)),
    Effect.repeat({ until: (size) => size > 0 }),
    Effect.andThen(Clock.currentTimeMillis),
    Effect.map((now) => now / 1000)
  );
}, Effect.scoped);

it.effect("a connection that falls silent counts as lost", () =>
  Effect.gen(function* () {
    const seconds = yield* secondsUntilReconnect(
      HttpServerResponse.stream(
        Stream.concat(
          Stream.make(new TextEncoder().encode(": keepalive\n\n")),
          Stream.never
        ),
        { contentType: "text/event-stream" }
      )
    );

    assert.isAtLeast(seconds, 45);
    assert.isAtMost(seconds, 50);
  })
);

it.effect("a server that never answers counts as lost", () =>
  Effect.gen(function* () {
    const seconds = yield* secondsUntilReconnect(
      HttpServerResponse.stream(Stream.never, {
        contentType: "text/event-stream",
      })
    );

    assert.isAtLeast(seconds, 45);
    assert.isAtMost(seconds, 50);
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
    const seconds = yield* secondsUntilReconnect(
      HttpServerResponse.text(`${answer}\n\n`, {
        contentType: "text/event-stream",
      })
    );

    assert.isAtMost(seconds, 5);
  })
);
