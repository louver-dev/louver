import { assert, vi } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { LiveFlags } from "@louver/server/live-flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Order from "effect/Order";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { onSqlite } from "../setup/databases.ts";
import { Services, createShop, serving } from "../setup/shop.ts";

onSqlite(Services, (it) => {
  it.effect("while nothing changes, the lists are not read again", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const { projectId } = inProduction;
      const database = { ...(yield* Database) };
      const reads = vi.spyOn(database, "snapshot");

      const seen = yield* Effect.gen(function* () {
        const { watch } = yield* LiveFlags;
        const parts = [{ part: "flags" }, { part: "segments" }] as const;

        const events = yield* watch({ parts, projectId }).pipe(
          Stream.filter((event) => "version" in event),
          Stream.map(({ _tag }) => _tag),
          Stream.toQueue({ capacity: "unbounded" })
        );

        const first = yield* Queue.takeN(events, 2);
        const readsAtFirst = reads.mock.calls.length;

        yield* TestClock.adjust("4 minutes");

        const readsLater = reads.mock.calls.length;

        yield* flags.saveConfig({
          ...inProduction,
          config: serving("on"),
          expectedRevision: 0,
        });

        return {
          afterSave: yield* Queue.take(events),
          first: Arr.sort(first, Order.String),
          readsAtFirst,
          readsLater,
        };
      }).pipe(
        Effect.provide(
          LiveFlags.layer.pipe(
            Layer.provide(Layer.succeed(Database, database))
          ),
          { local: true }
        )
      );

      assert.deepStrictEqual(seen, {
        afterSave: "Changed",
        first: ["SegmentsSnapshot", "Snapshot"],
        readsAtFirst: 2,
        readsLater: 2,
      });
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
