import { assert, it } from "@effect/vitest";
import { Management, actAs } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { AppWithAudit, createKey } from "#test/setup/server.ts";
import { App, createColor, shop } from "#test/setup/shop.ts";

it.live(
  "an audited app that also serves flags records each change, in whatever order its layers are",
  () =>
    Effect.gen(function* () {
      const { deleteKey } = yield* createKey("server");
      const ref = yield* createColor({ clientSide: false });
      const { auditLog, environments } = yield* Management;

      yield* deleteKey;

      yield* environments.delete(ref);

      const changes = yield* auditLog.ofInstallation({});

      assert.deepStrictEqual(
        Arr.map(changes, ({ event }) => event._tag),
        [
          "environment.deleted",
          "sdkKey.deleted",
          "flag.created",
          "sdkKey.created",
          "environment.created",
          "project.created",
        ]
      );
    }).pipe(Effect.provide(AppWithAudit))
);

it.effect("only an admin gets an environment that does not exist", () =>
  Effect.gen(function* () {
    const { environmentByKey } = yield* Management;
    const { projectId } = yield* environmentByKey(shop);

    const stagingAs = (role: "admin" | "editor") =>
      environmentByKey({ ...shop, environment: "staging" }).pipe(
        actAs({ id: "ada", roles: new Map([[projectId, role]]) })
      );

    const { _tag } = yield* Effect.flip(stagingAs("editor"));

    assert.strictEqual(_tag, "Forbidden");

    assert.strictEqual((yield* stagingAs("admin")).projectId, projectId);
  }).pipe(Effect.provide(App))
);
