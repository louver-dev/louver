import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import * as Tracer from "effect/Tracer";

import { Flags, color } from "#test/setup/app.ts";
import {
  connect,
  passSeconds,
  showAll,
  unknownKey,
} from "#test/setup/louver-server.ts";

const url = "https://louver.example.com";

const neverAnswers = () => Effect.never;

const staysOpen =
  (
    status: Parameters<typeof HttpStatus.fromLiteral>[0],
    cancel?: () => Promise<undefined>
  ) =>
  () =>
    Effect.sync(
      () =>
        new Response(
          new ReadableStream<Uint8Array<ArrayBuffer>>({
            start: (answer) => {
              answer.enqueue(new TextEncoder().encode(": keepalive\n\n"));
            },
            ...(cancel && { cancel }),
          }),
          { status: HttpStatus.fromLiteral(status) }
        )
    );

const neverEnds = () => Promise.withResolvers<undefined>().promise;

const breaks = () =>
  Effect.sync(
    () =>
      new Response(
        new ReadableStream({
          pull: (answer) => {
            answer.error(new Error("connection reset"));
          },
        })
      )
  );

const areOpen = ({
  requests,
}: Pick<Effect.Success<ReturnType<typeof connect>>, "requests">) =>
  Arr.map(requests, ({ request }) => !request.signal.aborted);

const withoutEncryption = (host: string) => {
  const address = new URL(url);

  address.protocol = "http:";

  address.host = host;

  return address.href;
};

describe("the connection to a server", () => {
  it.effect("makes only the first reads wait, for at most 5 seconds", () =>
    Effect.gen(function* () {
      const { get } = yield* connect(neverAnswers);
      const first = yield* Effect.forkChild(get(color));

      yield* passSeconds(4);

      assert.isUndefined(first.pollUnsafe());

      yield* passSeconds(1);

      const value = yield* Fiber.join(first);
      const second = yield* get(color);

      assert.deepStrictEqual([value, second], ["grey", "grey"]);
    })
  );

  it.effect("makes the first read wait, also a long time after the start", () =>
    Effect.gen(function* () {
      const { get } = yield* connect(neverAnswers);

      yield* passSeconds(20);

      const first = yield* Effect.forkChild(get(color));

      yield* passSeconds(4);

      assert.isUndefined(first.pollUnsafe());

      yield* passSeconds(1);

      assert.isDefined(first.pollUnsafe());
    })
  );

  it.effect.each([
    { handler: neverAnswers, what: "never answers" },
    { handler: staysOpen("Ok"), what: "falls silent" },
    {
      handler: staysOpen("Ok", neverEnds),
      what: "falls silent and the body cannot be cancelled",
    },
  ])("starts again after 45 seconds if the server $what", ({ handler }) =>
    Effect.gen(function* () {
      const server = yield* connect(handler);

      yield* passSeconds(44);

      assert.deepStrictEqual(areOpen(server), [true]);

      yield* passSeconds(3);

      assert.deepStrictEqual(areOpen(server), [false, true]);

      assert.include(
        Arr.join(server.log, "\n"),
        "Louver sent nothing for 45 seconds"
      );
    })
  );

  it.effect(
    "starts again quickly at first, and then at least every 30 seconds",
    () =>
      Effect.gen(function* () {
        const server = yield* connect(staysOpen("ServiceUnavailable"));

        yield* passSeconds(5, 0.1);

        yield* passSeconds(295);

        const times = Arr.map(server.requests, ({ at }) => at);

        const pauses = Arr.zipWith(
          Arr.drop(times, 1),
          times,
          (after, before) => after - before
        );

        assert.approximately(pauses[0] ?? 0, 0.5, 0.25);

        assert.isTrue(Arr.every(pauses, (pause) => pause <= 31));

        assert.isTrue(
          Arr.every(Arr.takeRight(pauses, 5), (pause) => pause >= 19)
        );

        assert.notInclude(areOpen(server), true);
      })
  );

  it.effect(
    "ends if the server rejects the key, and does not start again",
    () =>
      Effect.gen(function* () {
        const server = yield* connect(staysOpen("Unauthorized"));

        yield* passSeconds(120);

        assert.deepStrictEqual(areOpen(server), [false]);
      })
  );

  it.effect.each(["Ok", "Unauthorized", "ServiceUnavailable"] as const)(
    "cancels the answer with the status %s, also if `fetch` ignores the signal",
    (status) =>
      Effect.gen(function* () {
        const scope = yield* Scope.make();
        let cancelled = 0;

        const { requests } = yield* connect(
          staysOpen(status, () => {
            cancelled += 1;

            return Promise.reject(new Error("already gone"));
          })
        ).pipe(Scope.provide(scope));

        yield* passSeconds(2);

        yield* Scope.close(scope, Exit.void);

        assert.isAbove(cancelled, 0);

        assert.strictEqual(cancelled, requests.length);
      })
  );

  it.effect("cancels an answer that comes after the end of the layer", () =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();
      const isSent = yield* Deferred.make();
      let cancelled = 0;

      const { requests } = yield* connect(() =>
        Effect.andThen(
          Deferred.await(isSent),
          staysOpen("Ok", () => {
            cancelled += 1;

            return Promise.resolve(undefined);
          })
        )
      ).pipe(Scope.provide(scope));

      yield* passSeconds(46);

      assert.deepStrictEqual(areOpen({ requests }), [false, true]);

      yield* Scope.close(scope, Exit.void);

      yield* Deferred.succeed(isSent, undefined);

      yield* passSeconds(1);

      assert.strictEqual(cancelled, 2);
    })
  );

  it.effect.each([
    { body: "a body" },
    { body: "a body that cannot be cancelled", cancel: neverEnds },
  ])("ends with the layer if the answer has $body", ({ cancel }) =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();

      const server = yield* connect(staysOpen("Ok", cancel)).pipe(
        Scope.provide(scope)
      );

      yield* passSeconds(1);

      assert.deepStrictEqual(areOpen(server), [true]);

      yield* Scope.close(scope, Exit.void);

      assert.deepStrictEqual(areOpen(server), [false]);
    })
  );

  it.effect.each([
    { handler: () => Effect.die(new Error("no network")), why: "no network" },
    { handler: staysOpen("ServiceUnavailable"), why: "status 503" },
    { handler: breaks, why: "connection reset" },
  ])(
    "has problems that the log names without the key: $why",
    ({ handler, why }) =>
      Effect.gen(function* () {
        const { log } = yield* connect(handler);

        yield* passSeconds(1);

        const text = Arr.join(log, "\n");

        assert.include(text, why);

        assert.notInclude(text, unknownKey);
      })
  );

  it.effect("leaves no trace with the key", () => {
    const spans: Tracer.Span[] = [];

    const tracer = Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options);

        spans.push(span);

        return span;
      },
    });

    return Effect.gen(function* () {
      yield* connect(staysOpen("Unauthorized"));

      yield* passSeconds(1);

      assert.notInclude(showAll(spans), unknownKey);
    }).pipe(Effect.withSpan("app"), Effect.withTracer(tracer));
  });

  it.effect(
    "causes a warning if the secret key goes to another computer without encryption",
    () =>
      Effect.gen(function* () {
        const other = yield* connect(neverAnswers, {
          url: withoutEncryption("louver.example.com"),
        });

        const own = yield* connect(neverAnswers, {
          url: withoutEncryption("localhost:3000"),
        });

        assert.lengthOf(other.log, 1);

        assert.include(
          other.log[0],
          "The SDK key goes to louver.example.com without encryption"
        );

        assert.deepStrictEqual(own.log, []);
      })
  );
});

describe("a layer for a server", () => {
  it.effect.each([
    { sdkKey: unknownKey, text: "Invalid URL", url: "louver.example.com" },
    { sdkKey: "", text: "`sdkKey` is not an SDK key of Louver", url },
    { sdkKey: "se\ncret", text: "`sdkKey` is not an SDK key of Louver", url },
  ])("does not start with $url and the key $sdkKey", ({ text, ...options }) =>
    Effect.gen(function* () {
      const defect = yield* connect(neverAnswers, options).pipe(
        Effect.catchDefect(Effect.succeed)
      );

      assert.instanceOf(defect, TypeError);

      assert.strictEqual(String(defect), `TypeError: ${text}`);
    })
  );

  it.effect("fails if the SDK key is not in the configuration", () => {
    const NoConfig = ConfigProvider.layer(ConfigProvider.fromUnknown({}));

    const FlagsLive = Flags.layer({
      sdkKey: Config.Redacted("LOUVER_KEY"),
      url,
    }).pipe(Layer.provide(NoConfig));

    return Effect.gen(function* () {
      const { _tag } = yield* FlagsLive.pipe(Layer.build, Effect.flip);

      assert.strictEqual(_tag, "ConfigError");
    });
  });
});
