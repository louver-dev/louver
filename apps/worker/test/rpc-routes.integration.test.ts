import { NodeHttpClient } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import { Effect, Queue } from "effect";
import { HttpClientRequest, HttpStatus } from "effect/http";

import { openBrowser, startApp } from "./setup/app.ts";

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("rejects a page of another site", () =>
    Effect.gen(function* () {
      const { href } = yield* startApp();
      const page = yield* openBrowser(href, "https://attacker.test");
      const { status } = yield* page.post("/louver/rpc", {});

      assert.strictEqual(status, HttpStatus.fromLiteral("Forbidden"));
    })
  );

  test.effect("rejects a body of more than 1 MiB", () =>
    Effect.gen(function* () {
      const { href } = yield* startApp();
      const { post } = yield* openBrowser(href);
      const { status } = yield* post("/louver/rpc", "a".repeat(1_100_000));

      assert.strictEqual(status, HttpStatus.fromLiteral("PayloadTooLarge"));
    })
  );

  test.effect("logs a call that does not exist", () =>
    Effect.gen(function* () {
      const { href, logs } = yield* startApp();
      const { client } = yield* openBrowser(href);

      yield* HttpClientRequest.post("/louver/rpc").pipe(
        HttpClientRequest.bodyText(
          '{"_tag":"Request","headers":[],"id":"1","payload":null,"tag":"nope"}\n'
        ),
        client.execute
      );

      assert.include(yield* Queue.take(logs), '"outcome":"invalid"');
    })
  );
});
