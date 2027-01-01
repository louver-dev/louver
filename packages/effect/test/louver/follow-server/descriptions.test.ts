import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import {
  openLouver,
  passSeconds,
  recordRequests,
  unknownKey,
} from "#test/setup/louver-server.ts";
import { Shop } from "#test/setup/shop.ts";

const noFlags = 'data: {"flags":{},"segments":{},"version":1}\n\n';

const secret = Redacted.make(unknownKey);

const connectShop = Effect.fnUntraced(function* (
  handler: (request: Request) => Effect.Effect<Response>,
  key: Redacted.Redacted = secret
) {
  const { log, requests, services } = yield* recordRequests(handler);

  yield* Shop.layer({
    sdkKey: Config.succeed(key),
    url: "https://louver.example.com",
  }).pipe(Layer.build, Effect.provide(services));

  return {
    log,
    descriptions: () =>
      Arr.filter(requests, ({ request }) => request.method === "PUT").length,
  };
});

const answerNothing = Effect.sync(
  () => new Response(null, { status: HttpStatus.fromLiteral("NotFound") })
);

const answerNoFlags = Effect.sync(
  () =>
    new Response(
      new ReadableStream({
        start: (body) => {
          body.enqueue(new TextEncoder().encode(noFlags));
        },
      })
    )
);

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

  it.effect("needs no answer, but an unknown version is an error", () =>
    Effect.gen(function* () {
      const older = yield* connectShop(({ method }) =>
        method === "GET" ? answerNoFlags : answerNothing
      );

      const unknown = yield* connectShop(() => answerNothing);

      yield* passSeconds(20);

      assert.strictEqual(older.descriptions(), 1);

      assert.deepStrictEqual(older.log, []);

      assert.lengthOf(unknown.log, 1);

      assert.include(unknown.log[0], "Louver is not at this `url`");
    })
  );
});
