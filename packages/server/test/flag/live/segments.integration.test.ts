import { assert } from "@effect/vitest";
import { Flags } from "@louver/server/flags";
import { LiveFlags } from "@louver/server/live-flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { onSqlite } from "#test/setup/databases.ts";
import { applySegmentsEvent } from "#test/setup/live/segments.ts";
import { createTesters, serving, servingSegment } from "#test/setup/shop.ts";
import { Watching } from "#test/setup/watched-lists.ts";

onSqlite(Watching, (it) => {
  it.effect("sends the changes of segments and how many flags use them", () =>
    Effect.gen(function* () {
      const { watch } = yield* LiveFlags;
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, projectId, segment } = yield* createTesters;

      const elements = yield* watch({
        parts: [{ part: "segments" }],
        projectId,
      }).pipe(Stream.toQueue({ capacity: "unbounded" }));

      const save = (
        expectedRevision: number,
        config: Parameters<(typeof flags)["saveConfig"]>[0]["config"]
      ) => flags.saveConfig({ ...inProduction, config, expectedRevision });

      const next = Queue.take(elements);

      const events = yield* Effect.all(
        [
          next,
          Effect.andThen(save(0, servingSegment(segment.key)), next),
          Effect.andThen(save(1, serving("on")), next),
          Effect.andThen(
            segments.delete({ projectId, segmentId: segment.id }),
            next
          ),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        Arr.map(
          Arr.scan(events, [], applySegmentsEvent),
          Arr.map(({ environments }) =>
            Arr.map(environments, ({ uses }) => uses)
          )
        ),
        [[], [[0, 0]], [[1, 0]], [[0, 0]], []]
      );
    })
  );
});
