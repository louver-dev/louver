import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, describe, it } from "@effect/vitest";
import { createLouver } from "@louver/js";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";

import { color } from "#test/setup/app.ts";
import { unknownKey } from "#test/setup/louver-server.ts";
import { Shop, shopUsers } from "#test/setup/shop.ts";
import { Teams, teamsAndUsers } from "#test/setup/teams.ts";

const noFlags = 'data: {"flags":{},"segments":{},"version":1}\n\n';

const startRecorder = Effect.gen(function* () {
  const received = yield* Queue.unbounded<{
    readonly body: string;
    readonly key: string | undefined;
    readonly type: string | undefined;
  }>();

  const events = Stream.make(noFlags).pipe(
    Stream.concat(Stream.never),
    Stream.encodeText
  );

  const record = Effect.gen(function* () {
    const { headers, text } = yield* HttpServerRequest.HttpServerRequest;

    yield* Queue.offer(received, {
      body: yield* text,
      key: headers["authorization"],
      type: headers["content-type"],
    });

    return HttpServerResponse.stream(events);
  });

  const route = HttpRouter.add("POST", "/louver/sdk/v1/rulesets", record);

  yield* HttpRouter.serve(route, {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(Layer.build);

  const { address } = yield* HttpServer.HttpServer;

  return { received, url: HttpServer.formatAddress(address) };
});

const optionsFor = (url: string) => ({
  sdkKey: Config.succeed(Redacted.make(unknownKey)),
  url,
});

describe("what an app says about its users", () => {
  it.live.each([
    {
      connect: (url: string) =>
        Shop.layer(optionsFor(url)).pipe(Layer.build, Effect.asVoid),
      body: '{"user":{"groups":["beta","staff"],"plan":["free","pro"],"seats":"number"}}',
      description: { user: shopUsers },
      name: "users",
    },
    {
      connect: (url: string) =>
        Teams.layer(optionsFor(url)).pipe(Layer.build, Effect.asVoid),
      body: '{"team":{"size":"number"},"user":{"plan":["free","pro"]}}',
      description: { contexts: teamsAndUsers },
      name: "teams and users",
    },
  ])("is the same with `@louver/js`: $name", ({ body, connect, description }) =>
    Effect.gen(function* () {
      const { received, url } = yield* startRecorder;

      yield* connect(url);

      const sent = yield* Queue.take(received);

      const louver = yield* Effect.acquireRelease(
        Effect.sync(() =>
          createLouver({ ...description, sdkKey: unknownKey, url })
        ),
        ({ close }) => Effect.sync(close)
      );

      yield* Effect.promise(() => louver.get(color));

      const sentByJs = yield* Queue.take(received);

      assert.deepStrictEqual(sent, sentByJs);

      assert.strictEqual(sent.body, body);
    }).pipe(Effect.scoped, Effect.provide(NodeHttpServer.layerTest))
  );
});
