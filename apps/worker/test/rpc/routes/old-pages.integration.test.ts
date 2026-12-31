import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { named } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { setUpOwner, startApp } from "#test/setup/app.ts";

const askLive = Effect.fnUntraced(function* (tag: string, question: string) {
  const installation = yield* startApp();
  const { client, rpc } = yield* setUpOwner(installation);
  const { id } = yield* rpc("projects.create", named("shop"));

  const answer = yield* HttpClientRequest.post("/louver/live").pipe(
    HttpClientRequest.bodyText(
      `{"_tag":"Request","headers":[],"id":"1","payload":{${question},"projectId":"${id}"},"tag":"${tag}"}\n`
    ),
    client.execute
  );

  const line = yield* answer.stream.pipe(
    Stream.decodeText,
    Stream.splitLines,
    Stream.runHead
  );

  return Option.getOrElse(line, () => "");
});

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("sends versions to a page that also names the parts", () =>
    Effect.gen(function* () {
      const line = yield* askLive("live.watch", `"parts":[{"part":"project"}]`);

      assert.match(line, /^\{"_tag":"Chunk",.*"_tag":"ProjectChanged"/u);
    })
  );

  test.effect("refuses a page that asks for all segments", () =>
    Effect.gen(function* () {
      const line = yield* askLive("live.snapshot", `"part":"segments"`);

      assert.match(
        line,
        /^\{"_tag":"Exit",.*"Unknown request tag: live\.snapshot"/u
      );
    })
  );
});
