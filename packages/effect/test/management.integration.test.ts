import { assert, it } from "@effect/vitest";
import { Management } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { AppWithAudit, createKey } from "./setup/server.ts";
import { createColor } from "./setup/shop.ts";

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
