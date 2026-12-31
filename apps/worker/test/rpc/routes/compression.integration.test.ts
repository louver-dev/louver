import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { named, testers } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { setUpOwner, startApp } from "#test/setup/app.ts";

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect(
    "compresses the segments of a project, but not a live stream",
    () =>
      Effect.gen(function* () {
        const installation = yield* startApp();
        const { client, rpc } = yield* setUpOwner(installation);
        const { id: projectId } = yield* rpc("projects.create", named("shop"));

        yield* Effect.forEach(
          ["one", "two", "three", "four"],
          (name) =>
            rpc("segments.create", { ...testers, ...named(name), projectId }),
          { concurrency: 1, discard: true }
        );

        const encodingOf = (tag: string, payload: string) =>
          HttpClientRequest.post("/louver/live", {
            headers: {
              "accept-encoding": "br",
              "sec-fetch-site": "same-origin",
            },
          }).pipe(
            HttpClientRequest.bodyText(
              `{"_tag":"Request","headers":[],"id":"1","payload":${payload},"tag":"${tag}"}\n`
            ),
            client.execute,
            Effect.map(({ headers }) => headers["content-encoding"])
          );

        const list = yield* encodingOf(
          "live.snapshot",
          `{"part":"segments","projectId":"${projectId}"}`
        );

        const stream = yield* encodingOf(
          "live.watch",
          `{"parts":[{"part":"segments"}],"projectId":"${projectId}"}`
        );

        assert.strictEqual(list, "br");

        assert.isUndefined(stream);
      })
  );
});
