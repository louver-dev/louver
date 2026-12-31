import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { named } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { setUpOwner, startApp } from "#test/setup/app.ts";

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("refuses the live calls of a page from before the update", () =>
    Effect.gen(function* () {
      const installation = yield* startApp();
      const { client, rpc } = yield* setUpOwner(installation);
      const { id } = yield* rpc("projects.create", named("shop"));

      const answers = yield* Effect.forEach(
        [
          `"payload":{"part":"segments","projectId":"${id}"},"tag":"flags.snapshot"`,
          `"payload":{"parts":[{"part":"project"}],"projectId":"${id}"},"tag":"flags.watch"`,
        ],
        (call) =>
          HttpClientRequest.post("/louver/live").pipe(
            HttpClientRequest.bodyText(
              `{"_tag":"Request","headers":[],"id":"1",${call}}\n`
            ),
            client.execute,
            Effect.flatMap(({ text }) => text)
          ),
        { concurrency: 1 }
      );

      Arr.forEach(answers, (answer) => {
        assert.match(
          answer,
          /^\{"_tag":"Exit",.*"Unknown request tag: flags\.\w+".*\}\n$/u
        );
      });
    })
  );
});
