import { assert, it } from "@effect/vitest";
import { Flag, Flags } from "@louver/effect";
import * as Arr from "effect/Array";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Logger from "effect/Logger";
import * as Redacted from "effect/Redacted";
import * as References from "effect/References";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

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

const flagServing = (key: string, value: string) =>
  `"${key}":{"clientSide":false,"fallthrough":{"type":"variant","variant":"only"},"offVariant":"only","on":true,"rules":[],"salt":"salt","targets":[],"variants":[{"id":"only","value":"${value}"}]}`;

const rulesetServing = (version: number, value: string) =>
  `data: {"flags":{${flagServing("color", value)}},"segments":{},"version":${version}}\n\n`;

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
  {
    advice: "Louver rejected this SDK key",
    key: Effect.succeed(unknownKey),
    reason: "unknown",
  },
  {
    advice: "Create a key of the kind `server`",
    key: Effect.map(createKey("client"), ({ sdkKey }) => sdkKey),
    reason: "for browsers",
  },
  {
    advice: "rejected this SDK key",
    key: Effect.succeed(
      Redacted.make("louver_server_first\nlouver_server_second")
    ),
    reason: "pasted with a line break",
  },
])(
  "an app whose key is $reason starts at once with its defaults, and the log says what to do without the key",
  ({ advice, key }) =>
    Effect.gen(function* () {
      const lines: string[] = [];

      const Lines = Logger.layer([
        Logger.map(Logger.formatJson, (line) => {
          lines.push(line);
        }),
      ]);

      const sdkKey = yield* key;

      const flags = yield* connect(sdkKey).pipe(
        Effect.timeout("2 seconds"),
        Effect.provide(Lines),
        Effect.provideService(References.MinimumLogLevel, "All")
      );

      const defaultColor = yield* flags.get(color);

      assert.strictEqual(defaultColor, "grey");

      const logs = Arr.join(lines, "\n");

      assert.include(logs, advice);

      assert.notMatch(logs, /louver_(?:client|server)_/u);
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

const threeFlags = Arr.join(
  [
    flagServing("color", "red"),
    flagServing("font", "mono"),
    flagServing("size", "large"),
  ],
  ","
);

const answerToChangesOnly = Stream.make(
  `data: {"flags":{${threeFlags}},"segments":{},"version":1}\n\n`,
  `data: {"flags":{${flagServing("color", "blue")}},"removed":{"flags":["size"],"segments":[]},"segments":{},"version":2}\n\n`
).pipe(Stream.concat(Stream.never), Stream.encodeText);

it.live("a remote app asks only for changes and applies them", () =>
  Effect.gen(function* () {
    const flags = yield* connect(unknownKey);

    yield* awaitValue(flags.changes(color), "blue");

    const font = yield* flags.get(Flag.string("font", { default: "none" }));
    const size = yield* flags.get(Flag.string("size", { default: "none" }));

    assert.deepStrictEqual({ font, size }, { font: "mono", size: "none" });
  }).pipe(
    Effect.scoped,
    Effect.provide(
      HttpServerRequest.HttpServerRequest.pipe(
        Effect.map(({ headers }) =>
          headers["louver-changes-only"] === "true"
            ? HttpServerResponse.stream(answerToChangesOnly, {
                contentType: "text/event-stream",
              })
            : HttpServerResponse.empty()
        ),
        answering
      )
    )
  )
);
