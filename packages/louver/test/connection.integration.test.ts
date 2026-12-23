import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as References from "effect/References";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { Flags } from "louver";

import { Louver, createKey } from "./setup/server.ts";
import { awaitValue, color, createColor, turnOn } from "./setup/shop.ts";

const unknownKey = Redacted.make(`louver_server_${"a".repeat(43)}`);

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

it.live.each([
  { key: Effect.succeed(unknownKey), reason: "unknown" },
  {
    key: Effect.map(createKey("client"), ({ sdkKey }) => sdkKey),
    reason: "of a client",
  },
])("an app whose key is $reason starts at once, with its defaults", ({ key }) =>
  Effect.gen(function* () {
    const flags = yield* connect(yield* key).pipe(Effect.timeout("2 seconds"));

    assert.strictEqual(yield* flags.get(color), "grey");
  }).pipe(Effect.scoped, Effect.provide(Louver))
);

it.live("no log shows a key that was pasted with a line break", () =>
  Effect.gen(function* () {
    const lines: string[] = [];

    const Lines = Logger.layer([
      Logger.map(Logger.formatJson, (line) => {
        lines.push(line);
      }),
    ]);

    yield* connect(
      Redacted.make("louver_server_first\nlouver_server_second")
    ).pipe(
      Effect.timeout("2 seconds"),
      Effect.provide(Lines),
      Effect.provideService(References.MinimumLogLevel, "All")
    );

    assert.include(lines.join("\n"), "rejected this SDK key");
    assert.notInclude(lines.join("\n"), "louver_server_");
  }).pipe(Effect.scoped, Effect.provide(Louver))
);

it.live("a key may end with the line break of its file", () =>
  Effect.gen(function* () {
    const { sdkKey } = yield* createKey("server");

    yield* createColor({ clientSide: false });

    const flags = yield* connect(Redacted.make(`${Redacted.value(sdkKey)}\n`));

    assert.strictEqual(yield* flags.get(color), "red");
  }).pipe(Effect.scoped, Effect.provide(Louver))
);

it.live("an app starts with its defaults while Louver is down", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;

    assert.strictEqual(yield* flags.get(color), "grey");
  }).pipe(
    Effect.provide(
      Flags.layerRemote({
        sdkKey: unknownKey,
        url: "http://127.0.0.1:9",
        waitAtMost: "100 millis",
      })
    )
  )
);

const answering = (
  answer:
    | Effect.Effect<HttpServerResponse.HttpServerResponse>
    | HttpServerResponse.HttpServerResponse
) =>
  HttpRouter.serve(HttpRouter.add("GET", "/louver/sdk/rulesets", answer), {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

const rulesetServing = (version: number, value: string) =>
  `data: {"flags":{"color":{"clientSide":false,"fallthrough":{"type":"variant","variant":"only"},"offVariant":"only","on":true,"rules":[],"salt":"salt","targets":[],"variants":[{"id":"only","value":"${value}"}]}},"segments":{},"version":${version}}\n\n`;

it.live("a remote app follows Louver to the rules of a restored backup", () =>
  Effect.gen(function* () {
    const flags = yield* connect(unknownKey);

    yield* Effect.sleep("100 millis");

    assert.strictEqual(yield* flags.get(color), "restored");
  }).pipe(
    Effect.scoped,
    Effect.provide(
      answering(
        HttpServerResponse.text(
          rulesetServing(2, "lost") + rulesetServing(1, "restored"),
          { contentType: "text/event-stream" }
        )
      )
    )
  )
);

const connectOnTestClock = Effect.fnUntraced(function* (
  answer: HttpServerResponse.HttpServerResponse
) {
  const requests = yield* Queue.unbounded<string>();
  const Server = answering(Effect.as(Queue.offer(requests, "request"), answer));

  const start = yield* connect(unknownKey).pipe(
    Effect.provide(yield* Layer.build(Server)),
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
      received.map(() => now / 1000)
    ),
    Effect.replicateEffect(seconds)
  );

  return requestsAt
    .flat()
    .map((second, index, all) => second - (all[index - 1] ?? 0));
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
    assert.strictEqual(yield* flags.get(color), "grey");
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
    assert.isTrue(pauses.every((pause) => pause <= 31));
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
