import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, it } from "@effect/vitest";
import { Flags } from "@louver/effect";
import { Flag, createLouver } from "@louver/js";
import type { Database } from "@louver/js/types";
import { logTo } from "@louver/server/test-log";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { connect, unknownKey } from "#test/setup/remote-app.ts";
import { awaitValue, color } from "#test/setup/shop.ts";

const jsColor = Flag.string("color", { default: "grey" });

const users = Arr.makeBy(50, (index) => ({ user: { key: `user-${index}` } }));

const openShop = Effect.gen(function* () {
  let saved: Parameters<Database["save"]>[0] | undefined;

  const louver = createLouver({
    database: {
      load: () => Promise.resolve(saved),
      save: (next) => {
        saved = next;

        return Promise.resolve(true);
      },
    },
  });

  const people = louver.as({ id: "1", role: "admin" });

  const server = yield* HttpRouter.add(
    "GET",
    "/louver/sdk/rulesets",
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const webRequest = yield* HttpServerRequest.toWeb(request);

      const answer = yield* Effect.promise(() => louver.handler(webRequest));

      return HttpServerResponse.fromWeb(answer);
    })
  ).pipe(
    HttpRouter.serve,
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.build
  );

  return {
    louver,
    people,
    connectWith: (sdkKey: Redacted.Redacted) =>
      connect(sdkKey).pipe(Effect.provide(server)),
    createKey: (kind: "client" | "server") =>
      Effect.promise(() => people.createSdkKey({ kind, name: "Mails" })).pipe(
        Effect.map((secret) => Redacted.make(secret))
      ),
  };
});

it.live(
  "a remote app has the same values as the app with the database, and gets its changes",
  () =>
    Effect.gen(function* () {
      const { connectWith, createKey, louver, people } = yield* openShop;

      yield* Effect.promise(() =>
        people.serve(jsColor, "red", { percent: 50, users: ["ada"] })
      );

      const sdkKey = yield* createKey("server");

      const flags = yield* connectWith(sdkKey);

      const there = yield* Effect.forEach(
        users,
        (user) => flags.get(color).pipe(Flags.withContext(user)),
        { concurrency: 1 }
      );

      const here = yield* Effect.forEach(
        users,
        (user) => Effect.promise(() => louver.get(jsColor, user)),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(there, here);

      assert.sameMembers(Arr.dedupe(here), ["red", "grey"]);

      yield* Effect.promise(() =>
        people.serve(jsColor, "blue", { replace: true })
      );

      yield* awaitValue(flags.changes(color), "blue");
    }).pipe(Effect.scoped)
);

it.live("a remote app says what is wrong with its key", () =>
  Effect.gen(function* () {
    const { connectWith, createKey } = yield* openShop;

    const adviceFor = Effect.fnUntraced(function* (sdkKey: Redacted.Redacted) {
      const lines: string[] = [];

      yield* connectWith(sdkKey).pipe(Effect.provide(logTo(lines)));

      return Arr.join(lines, "\n");
    });

    const clientKey = yield* createKey("client");

    const unknown = yield* adviceFor(unknownKey);

    const forBrowsers = yield* adviceFor(clientKey);

    assert.include(unknown, "Louver rejected this SDK key");

    assert.include(forBrowsers, "Create a key of the kind `server`");

    assert.isFalse(Str.includes("Trying again")(unknown + forBrowsers));
  }).pipe(Effect.scoped)
);
