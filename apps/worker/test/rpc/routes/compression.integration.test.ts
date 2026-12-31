import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { named, testers } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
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
          Arr.makeBy(8, (index) => `testers-${index}`),
          (name) =>
            rpc("segments.create", { ...testers, ...named(name), projectId }),
          { concurrency: 1, discard: true }
        );

        const { id: environmentId } = yield* rpc("environments.create", {
          ...named("production"),
          projectId,
        });

        const encodingOf = (path: string, tag: string, payload: string) =>
          HttpClientRequest.post(path, {
            headers: {
              "accept-encoding": "br",
              "sec-fetch-site": "same-origin",
            },
          }).pipe(
            HttpClientRequest.bodyText(
              `{"_tag":"Request","headers":[],"id":"1","payload":{${payload}"projectId":"${projectId}"},"tag":"${tag}"}\n`
            ),
            client.execute,
            Effect.map(({ headers }) => headers["content-encoding"])
          );

        const list = yield* encodingOf(
          "/louver/rpc",
          "segments.page",
          `"environmentId":"${environmentId}","language":"en","query":"","rows":50,`
        );

        const stream = yield* encodingOf("/louver/live", "live.watch", "");

        assert.strictEqual(list, "br");

        assert.isUndefined(stream);
      })
  );
});
