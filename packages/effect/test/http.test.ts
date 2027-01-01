import { assert, describe, it } from "@effect/vitest";
import * as LouverHttp from "@louver/effect/LouverHttp";
import { createClient } from "@louver/js";
import * as Arr from "effect/Array";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { Flags, color, createMemory } from "#test/setup/app.ts";
import {
  ReadBodies,
  Staging,
  fetchValues,
  startShop,
} from "#test/setup/http-shop.ts";
import { showAll } from "#test/setup/louver-server.ts";
import { user } from "#test/setup/sdk.ts";
import { recordSpans } from "#test/setup/spans.ts";

const valuesOf = Effect.fnUntraced(function* <E, R>(
  values: Stream.Stream<string, E, R>
) {
  const queue = yield* Queue.unbounded<string>();

  yield* values.pipe(
    Stream.runForEach((value) => Queue.offer(queue, value)),
    Effect.forkScoped
  );

  return { next: Queue.take(queue) };
});

describe("an app with `flagRoutes`", () => {
  it.live("gives a page its values, and each change at once", () =>
    Effect.gen(function* () {
      const { keys, paint, url } = yield* startShop();

      const client = yield* Effect.acquireRelease(
        Effect.sync(() =>
          createClient({ context: { user }, sdkKey: keys.client, url })
        ),
        ({ close }) => Effect.sync(close)
      );

      const { next } = yield* Stream.callback<string>((queue) =>
        Effect.promise(() => client.ready).pipe(
          Effect.andThen(
            Effect.sync(() => {
              Queue.offerUnsafe(queue, client.get(color));

              client.subscribe(color, (value) => {
                Queue.offerUnsafe(queue, value);
              });
            })
          )
        )
      ).pipe(valuesOf);

      const first = yield* next;

      yield* paint("blue");

      const second = yield* next;

      assert.deepStrictEqual([first, second], ["red", "blue"]);
    })
  );

  it.live("gives another app its flags, and each change at once", () =>
    Effect.gen(function* () {
      const { keys, paint, url } = yield* startShop();

      const context = yield* Flags.layer({
        sdkKey: Config.succeed(Redacted.make(keys.server)),
        url,
      }).pipe(Layer.build);

      const { changes } = Context.get(context, Flags);
      const { next } = yield* changes(color, { user }).pipe(valuesOf);
      const first = yield* next;

      yield* paint("blue");

      const second = yield* next;

      assert.deepStrictEqual([first, second], ["red", "blue"]);
    })
  );

  it.live(
    "still has its own pages, and lets a browser of another page ask",
    () =>
      Effect.gen(function* () {
        const { http } = yield* startShop();
        const page = yield* http.get("/");
        const text = yield* page.text;

        const { headers, status } = yield* http.execute(
          HttpClientRequest.options("/louver/sdk/v1/flags")
        );

        assert.strictEqual(text, "the shop");

        assert.strictEqual(status, HttpStatus.fromLiteral("NoContent"));

        assert.strictEqual(headers["access-control-allow-origin"], "*");
      })
  );

  it.live.each<{
    readonly options: Parameters<typeof LouverHttp.flagRoutes>[1];
    readonly path: string;
  }>([
    { options: {}, path: "" },
    { options: { prefix: "/shop" }, path: "/shop" },
    { options: { prefix: "/a/b/" }, path: "/a/b" },
  ])(
    "reads a body that a middleware read before, with $options",
    ({ options, path }) =>
      Effect.gen(function* () {
        const { http, keys } = yield* startShop({
          routes: Layer.merge(
            ReadBodies,
            LouverHttp.flagRoutes(Flags, options)
          ),
        });

        const { event, status } = yield* fetchValues(http, keys.client, path);

        assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));

        assert.include(event, '"red"');
      })
  );

  it.live.each([
    { name: "", routes: LouverHttp.flagRoutes(Flags) },
    {
      name: ", also after a middleware read it",
      routes: Layer.merge(ReadBodies, LouverHttp.flagRoutes(Flags)),
    },
  ])("refuses a body that is longer than 64 KiB$name", ({ routes }) =>
    Effect.gen(function* () {
      const { http } = yield* startShop({ routes });
      const { status } = yield* fetchValues(http, Str.repeat(40_000)("ä"));

      assert.strictEqual(status, HttpStatus.fromLiteral("PayloadTooLarge"));
    })
  );

  it.live("can answer for several services of an app", () =>
    Effect.gen(function* () {
      const { http, keys } = yield* startShop({
        routes: Layer.merge(
          LouverHttp.flagRoutes(Flags, { prefix: "/shop" }),
          LouverHttp.flagRoutes(Staging, { prefix: "/staging" })
        ).pipe(
          Layer.provide(Staging.layer({ database: createMemory().database }))
        ),
      });

      const ofShop = yield* fetchValues(http, keys.client, "/shop");
      const ofStaging = yield* fetchValues(http, keys.client, "/staging");

      assert.deepStrictEqual(
        [ofShop.status, ofStaging.status],
        Arr.map(["Ok", "ServiceUnavailable"] as const, (name) =>
          HttpStatus.fromLiteral(name)
        )
      );
    })
  );

  it.live("leaves no SDK key in its traces and logs", () => {
    const { spans, tracer } = recordSpans();

    return Effect.gen(function* () {
      const { http, keys, log } = yield* startShop();

      const requests = [
        HttpClientRequest.post("/louver/sdk/v1/flags").pipe(
          HttpClientRequest.bodyText(`{"context":{},"sdkKey":"${keys.client}"}`)
        ),
        HttpClientRequest.get("/louver/sdk/v1/rulesets").pipe(
          HttpClientRequest.bearerToken(keys.server)
        ),
      ];

      yield* Effect.forEach(
        requests,
        (request) =>
          http
            .execute(request)
            .pipe(
              Effect.flatMap(({ stream }) =>
                stream.pipe(Stream.take(1), Stream.runDrain)
              )
            ),
        { concurrency: 1 }
      );

      yield* Effect.sleep("10 millis").pipe(
        Effect.repeat({ until: () => log.length === requests.length })
      );

      const spansOfServer = Arr.filter(spans, ({ kind }) => kind === "server");
      const text = showAll([log, spansOfServer]);

      assert.include(text, "/louver/sdk/v1/rulesets");

      assert.notInclude(text, keys.client);

      assert.notInclude(text, keys.server);
    }).pipe(Effect.withTracer(tracer));
  });
});
