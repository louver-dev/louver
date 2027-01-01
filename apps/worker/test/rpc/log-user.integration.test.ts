import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { checkout, named, serving } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";

import { owner, setUpOwner, startApp } from "#test/setup/app.ts";

const decodeEntry = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      level: Schema.String,
      rpcs: Schema.Array(
        Schema.Struct({
          environmentId: Schema.String,
          failure: Schema.String,
          flagId: Schema.String,
          name: Schema.String,
          outcome: Schema.String,
          projectId: Schema.String,
        })
      ),
      user: Schema.Struct({ id: Schema.String, name: Schema.String }),
    })
  )
);

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("says who could not save which flag, and why", () =>
    Effect.gen(function* () {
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

      const user = yield* rpc("users.current", undefined);

      yield* Queue.takeN(app.logs, 6);

      const place = { environmentId, flagId, projectId };

      yield* rpc("flags.saveConfig", {
        ...place,
        config: serving("on"),
        expectedRevision: 1,
      }).pipe(Effect.flip);

      const entry = yield* Queue.take(app.logs).pipe(
        Effect.flatMap((line) => decodeEntry(line))
      );

      assert.deepStrictEqual(entry, {
        level: "warn",
        rpcs: [
          {
            ...place,
            failure: "RevisionConflict",
            name: "flags.saveConfig",
            outcome: "failure",
          },
        ],
        user: { id: user.id, name: owner.name },
      });
    })
  );
});
