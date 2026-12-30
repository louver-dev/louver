import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { checkout, named } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { setUpOwner, startApp } from "#test/setup/app.ts";

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("compresses the flags of a project, but not a live stream", () =>
    Effect.gen(function* () {
      const installation = yield* startApp();
      const { client, rpc } = yield* setUpOwner(installation);
      const { id: projectId } = yield* rpc("projects.create", named("shop"));

      yield* Effect.forEach(
        ["one", "two", "three", "four"],
        (name) =>
          rpc("flags.create", { ...checkout, ...named(name), projectId }),
        { concurrency: 1, discard: true }
      );

      const encodingOf = (tag: string, payload: string) =>
        HttpClientRequest.post("/louver/live", {
          headers: { "accept-encoding": "br", "sec-fetch-site": "same-origin" },
        }).pipe(
          HttpClientRequest.bodyText(
            `{"_tag":"Request","headers":[],"id":"1","payload":${payload},"tag":"${tag}"}\n`
          ),
          client.execute,
          Effect.map(({ headers }) => headers["content-encoding"])
        );

      const list = yield* encodingOf(
        "flags.snapshot",
        `{"part":"flags","projectId":"${projectId}"}`
      );

      const stream = yield* encodingOf(
        "flags.watch",
        `{"projectId":"${projectId}"}`
      );

      assert.strictEqual(list, "br");

      assert.isUndefined(stream);
    })
  );
});
