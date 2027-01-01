import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { openBrowser, startApp } from "#test/setup/app.ts";

const tooLong = 1_048_577;

it.layer(NodeHttpClient.layerUndici, { excludeTestServices: true })((test) => {
  test.effect("a body that is too long arrives before the answer", () =>
    Effect.gen(function* () {
      const { href } = yield* startApp();
      const { client } = yield* openBrowser(href);
      const isSent = yield* Ref.make(false);

      const lastByte = Effect.sleep("300 millis").pipe(
        Effect.andThen(Ref.set(isSent, true)),
        Effect.as(new Uint8Array(1))
      );

      const body = Stream.make(new Uint8Array(tooLong - 1)).pipe(
        Stream.concat(Stream.fromEffect(lastByte))
      );

      const { status } = yield* HttpClientRequest.post(
        "/louver/sdk/v1/flags"
      ).pipe(
        HttpClientRequest.bodyStream(body, {
          contentLength: tooLong,
          contentType: "text/plain",
        }),
        client.execute
      );

      const isComplete = yield* Ref.get(isSent);

      assert.strictEqual(status, HttpStatus.fromLiteral("PayloadTooLarge"));

      assert.isTrue(isComplete);
    })
  );
});
