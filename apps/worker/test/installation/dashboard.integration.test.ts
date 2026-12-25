import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

import { openBrowser, startApp } from "../setup/app.ts";

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("serves the dashboard with its scripts and styles", () =>
    Effect.gen(function* () {
      const { href } = yield* startApp();
      const { client } = yield* openBrowser(href);
      const response = yield* client.get("/sign-in");
      const page = yield* response.text;

      const [script = ""] = /\/assets\/[^"]+\.js/u.exec(page) ?? [];
      const [styles = ""] = /\/assets\/[^"]+\.css/u.exec(page) ?? [];

      assert.include(page, "Set up Louver");

      for (const [path, type] of [
        [script, "text/javascript"],
        [styles, "text/css"],
      ] as const) {
        const { headers, status } = yield* client.get(path, {
          headers: { "accept-encoding": "gzip" },
        });

        assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));

        assert.include(headers["content-type"], type);

        assert.include(headers["cache-control"], "immutable");

        assert.strictEqual(headers["content-encoding"], "gzip");
      }

      const { status } = yield* client.head(script);

      assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));
    })
  );
});
