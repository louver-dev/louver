import { assert, it } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Management } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { AppWithAudit, createKey } from "./setup/server.ts";
import { createColor } from "./setup/shop.ts";

it.live(
  "an audited app that also serves flags records each change, in whatever order its layers are",
  () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { deleteKey } = yield* createKey("server");
      const ref = yield* createColor({ clientSide: false });
      const { environments } = yield* Management;

      yield* deleteKey;

      yield* environments.delete(ref);

      const rows = yield* select()
        .from(tables.auditEvents)
        .orderBy(tables.auditEvents.id);

      assert.deepStrictEqual(
        Arr.map(rows, ({ event }) => event["_tag"]),
        [
          "project.created",
          "environment.created",
          "sdkKey.created",
          "flag.created",
          "sdkKey.deleted",
          "environment.deleted",
        ]
      );
    }).pipe(Effect.provide(AppWithAudit))
);
