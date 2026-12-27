import { assert, it } from "@effect/vitest";
import { Flags } from "@louver/effect";
import * as Arr from "effect/Array";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Logger from "effect/Logger";
import * as Redacted from "effect/Redacted";
import * as References from "effect/References";
import * as Scope from "effect/Scope";

import { answering, connect, unknownKey } from "../setup/remote-app.ts";
import { Server, createKey } from "../setup/server.ts";
import {
  awaitValue,
  color,
  createColor,
  turnOnExceptForAda,
} from "../setup/shop.ts";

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

const rulesetServing = (version: number, value: string) =>
  `data: {"flags":{"color":{"clientSide":false,"fallthrough":{"type":"variant","variant":"only"},"offVariant":"only","on":true,"rules":[],"salt":"salt","targets":[],"variants":[{"id":"only","value":"${value}"}]}},"segments":{},"version":${version}}\n\n`;

it.live(
  "a remote app follows changes, and keeps its values without its key",
  () =>
    Effect.gen(function* () {
      const { deleteKey, sdkKey } = yield* createKey("server");
      const ref = yield* createColor({ clientSide: false });
      const flags = yield* connect(sdkKey);
      const atTheStart = yield* flags.get(color);

      yield* turnOnExceptForAda(ref);

      yield* awaitValue(flags.changes(color), "blue");

      yield* deleteKey;

      yield* Effect.sleep("300 millis");

      assert.strictEqual(atTheStart, "red");

      const withoutKey = yield* flags.get(color);

      assert.strictEqual(withoutKey, "blue");
    }).pipe(Effect.scoped, Effect.provide(Server))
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

    yield* turnOnExceptForAda(ref);

    yield* Effect.sleep("300 millis");

    const whileCut = yield* flags.get(color);

    yield* repair;

    yield* awaitValue(flags.changes(color), "blue");

    assert.strictEqual(whileCut, "red");
  }).pipe(Effect.scoped, Effect.provide(Server))
);

it.live.each([
  { key: Effect.succeed(unknownKey), reason: "unknown" },
  {
    key: Effect.map(createKey("client"), ({ sdkKey }) => sdkKey),
    reason: "of a client",
  },
])("an app whose key is $reason starts at once, with its defaults", ({ key }) =>
  Effect.gen(function* () {
    const sdkKey = yield* key;
    const flags = yield* connect(sdkKey).pipe(Effect.timeout("2 seconds"));

    const defaultColor = yield* flags.get(color);

    assert.strictEqual(defaultColor, "grey");
  }).pipe(Effect.scoped, Effect.provide(Server))
);

const logsWith = Effect.fnUntraced(function* (key: Redacted.Redacted) {
  const lines: string[] = [];

  const Lines = Logger.layer([
    Logger.map(Logger.formatJson, (line) => {
      lines.push(line);
    }),
  ]);

  yield* connect(key).pipe(
    Effect.timeout("2 seconds"),
    Effect.provide(Lines),
    Effect.provideService(References.MinimumLogLevel, "All")
  );

  return Arr.join(lines, "\n");
});

it.live("no log shows a key that was pasted with a line break", () =>
  Effect.gen(function* () {
    const logs = yield* logsWith(
      Redacted.make("louver_server_first\nlouver_server_second")
    );

    assert.include(logs, "rejected this SDK key");

    assert.notInclude(logs, "louver_server_");
  }).pipe(Effect.scoped, Effect.provide(Server))
);

it.live("the log says which key an app needs if its key is for browsers", () =>
  Effect.gen(function* () {
    const { sdkKey } = yield* createKey("client");
    const logs = yield* logsWith(sdkKey);

    assert.include(logs, "Create a key of the kind `server`");
  }).pipe(Effect.scoped, Effect.provide(Server))
);

it.live("a key may end with the line break of its file", () =>
  Effect.gen(function* () {
    const { sdkKey } = yield* createKey("server");

    yield* createColor({ clientSide: false });

    const flags = yield* connect(Redacted.make(`${Redacted.value(sdkKey)}\n`));

    const servedColor = yield* flags.get(color);

    assert.strictEqual(servedColor, "red");
  }).pipe(Effect.scoped, Effect.provide(Server))
);

it.live("an app starts with its defaults while Louver is down", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;

    const whileDown = yield* flags.get(color);

    assert.strictEqual(whileDown, "grey");
  }).pipe(
    Effect.provide(
      Flags.layerRemote({
        sdkKey: Config.succeed(unknownKey),
        url: "http://127.0.0.1:9",
        waitAtMost: "100 millis",
      })
    )
  )
);

it.live("a remote app follows Louver to the rules of a restored backup", () =>
  Effect.gen(function* () {
    const flags = yield* connect(unknownKey);

    yield* awaitValue(flags.changes(color), "restored");

    const restored = yield* flags.get(color);

    assert.strictEqual(restored, "restored");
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
