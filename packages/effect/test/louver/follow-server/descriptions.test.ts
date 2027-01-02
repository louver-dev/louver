import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";

import { checkout } from "#test/setup/app.ts";
import {
  openLouver,
  passSeconds,
  recordRequests,
  unknownKey,
} from "#test/setup/louver-server.ts";
import { Shop } from "#test/setup/shop.ts";

const problemEvent = (problem: string) =>
  `data: {"flags":{},"problem":"${problem}","removed":{"flags":[],"segments":[]},"segments":{},"version":1}\n\n`;

const secret = Redacted.make(unknownKey);

const refusedWith = (name: Parameters<typeof HttpStatus.fromLiteral>[0]) =>
  new Response("no", { status: HttpStatus.fromLiteral(name) });

const connectShop = Effect.fnUntraced(function* (
  handler: (request: Request) => Effect.Effect<Response>,
  key: Redacted.Redacted = secret
) {
  const { log, requests, services } = yield* recordRequests(handler);

  const context = yield* Shop.layer({
    sdkKey: Config.succeed(key),
    url: "https://louver.example.com",
  }).pipe(Layer.build, Effect.provide(services));

  return {
    log,
    requests,
    shop: Context.get(context, Shop),
    descriptions: () =>
      Arr.filter(requests, ({ request }) => request.method === "POST").length,
  };
});

describe("what an app says about its users", () => {
  it.effect("arrives again with each new connection", () =>
    Effect.gen(function* () {
      const { endAnswers, handler, keys } = yield* openLouver;

      const { descriptions, log } = yield* connectShop(
        handler,
        Redacted.make(keys.server)
      );

      yield* passSeconds(2);

      const first = descriptions();

      yield* endAnswers;

      yield* passSeconds(3);

      assert.deepStrictEqual([first, descriptions()], [1, 2]);

      assert.lengthOf(log, 1);
    })
  );

  it.effect("can have problems, which the log has once each", () =>
    Effect.gen(function* () {
      const { edit, handler, keys, sendToAll } = yield* openLouver;

      yield* edit((people) => people.turnOn(checkout));

      const { log, shop } = yield* connectShop(
        handler,
        Redacted.make(keys.server)
      );

      const before = yield* shop.get(checkout);

      yield* Effect.forEach(
        ["One.", "Two.", "One."],
        (problem) => sendToAll(problemEvent(problem)),
        { concurrency: 1 }
      );

      yield* passSeconds(2);

      const after = yield* shop.get(checkout);

      assert.deepStrictEqual([before, after], [true, true]);

      assert.lengthOf(log, 2);

      assert.include(log[1], "Two.");
    })
  );

  it.effect.each([403, 404, 405, 413])(
    "costs no flags if something answers it with the status %i for a while",
    (status) =>
      Effect.gen(function* () {
        const { edit, endAnswers, handler, keys } = yield* openLouver;

        yield* edit((people) => people.turnOn(checkout));

        const isRefusing = yield* Ref.make(true);

        const { log, requests, shop } = yield* connectShop(
          (request) =>
            Ref.get(isRefusing).pipe(
              Effect.flatMap((refuses) =>
                refuses && request.method === "POST"
                  ? Effect.succeed(new Response("no", { status }))
                  : handler(request)
              )
            ),
          Redacted.make(keys.server)
        );

        const isOn = yield* shop.get(checkout);

        yield* Ref.set(isRefusing, false);

        yield* endAnswers;

        yield* passSeconds(3);

        assert.isTrue(isOn);

        assert.deepStrictEqual(
          Arr.map(requests, ({ request }) => request.method),
          ["POST", "GET", "POST"]
        );

        assert.lengthOf(log, 2);

        assert.include(log[0], `status ${status}`);
      })
  );

  it.effect.each([
    { answer: refusedWith("ServiceUnavailable"), problem: "status 503" },
    { answer: new Response("data: {}\n\n"), problem: "cannot use an answer" },
  ])(
    "is no problem if it arrives after all, and only `$problem` came before",
    ({ answer, problem }) =>
      Effect.gen(function* () {
        const { handler, keys } = yield* openLouver;
        const answers = yield* Queue.unbounded<Response>();

        yield* Queue.offerAll(answers, [
          refusedWith("TooManyRequests"),
          answer,
        ]);

        const { log, requests } = yield* connectShop(
          (request) =>
            Queue.poll(answers).pipe(
              Effect.flatMap(
                Option.match({
                  onNone: () => handler(request),
                  onSome: Effect.succeed,
                })
              )
            ),
          Redacted.make(keys.server)
        );

        yield* passSeconds(3);

        assert.deepStrictEqual(
          Arr.map(requests, ({ request }) => request.method),
          ["POST", "GET", "POST"]
        );

        assert.lengthOf(log, 1);

        assert.include(log[0], problem);
      })
  );
});
