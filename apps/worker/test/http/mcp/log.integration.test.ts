import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { checkout, named, serving } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";

import { owner, setUpOwner, startApp } from "#test/setup/app.ts";
import { callTool } from "#test/setup/assistant.ts";

const typed = "typed";

const decodeEntry = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      level: Schema.String,
      tools: Schema.Array(Schema.Record(Schema.String, Schema.String)),
      user: Schema.Struct({ id: Schema.String, name: Schema.String }),
    })
  )
);

const openShop = Effect.gen(function* () {
  const app = yield* startApp();
  const { rpc } = yield* setUpOwner(app);
  const { id: projectId } = yield* rpc("projects.create", named("shop"));

  const { id: environmentId } = yield* rpc("environments.create", {
    ...named("production"),
    projectId,
  });

  const { id: flagId } = yield* rpc("flags.create", {
    ...checkout,
    projectId,
  });

  const { secret } = yield* rpc("accessTokens.create", {
    expiresAt: Option.none(),
    limits: noLimits,
    name: NameSchema.make("The assistant"),
  });

  const { id } = yield* rpc("users.current", undefined);

  yield* Queue.takeN(app.logs, 7);

  return {
    secret,
    href: app.href,
    logs: app.logs,
    place: { environmentId, flagId, projectId },
    user: { id, name: owner.name },
  };
});

class Shop extends Context.Service<Shop, Effect.Success<typeof openShop>>()(
  "@louver/worker/test/http/mcp/log.integration.test/Shop"
) {
  static readonly layer = Layer.effect(this, openShop).pipe(
    Layer.provideMerge(NodeHttpClient.layerUndici)
  );
}

it.layer(Shop.layer)((test) => {
  test.effect("says what an assistant did for whom, without its input", () =>
    Effect.gen(function* () {
      const { href, logs, place, secret, user } = yield* Shop;
      const client = yield* HttpClient.HttpClient;

      const keys = {
        environment: "production",
        flag: checkout.key,
        project: "shop",
      };

      const config = serving("on");

      const entries = yield* Effect.forEach(
        [
          { arguments: { ...keys, on: true }, name: "turn_flag" },
          {
            arguments: { ...keys, config, expectedVersion: typed },
            name: "save_flag_config",
          },
          { arguments: { ...keys, flag: typed, on: true }, name: "turn_flag" },
          { arguments: { ...keys, on: typed }, name: "turn_flag" },
        ],
        Effect.fnUntraced(function* (call) {
          yield* client.execute(callTool(href, secret, call));

          const line = yield* Queue.take(logs);

          assert.notInclude(line, typed);

          return yield* decodeEntry(line);
        }),
        { concurrency: 1 }
      );

      const { projectId } = place;
      const level = "warn";
      const outcome = "refused";

      const expected = [
        {
          level: "info",
          tools: [{ ...place, name: "turn_flag", outcome: "success" }],
        },
        {
          level,
          tools: [
            {
              ...place,
              failure: "RevisionConflict",
              name: "save_flag_config",
              outcome,
            },
          ],
        },
        {
          level,
          tools: [
            { failure: "FlagNotFound", name: "turn_flag", outcome, projectId },
          ],
        },
        {
          level,
          tools: [
            {
              failure: "effect/ai/McpSchema/InvalidParams",
              name: "turn_flag",
              outcome: "failure",
            },
          ],
        },
      ];

      assert.deepStrictEqual(
        entries,
        Arr.map(expected, (entry) => ({ ...entry, user }))
      );
    })
  );
});
