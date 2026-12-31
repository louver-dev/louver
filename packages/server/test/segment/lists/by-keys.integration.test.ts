import { assert } from "@effect/vitest";
import { Access } from "@louver/server/access";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { SegmentLists } from "#server/segment/lists.ts";
import { onEachDatabase } from "#test/setup/databases.ts";
import {
  Services,
  createTesters,
  named,
  outcomeOf,
  testers,
  withMembers,
} from "#test/setup/shop.ts";

onEachDatabase(SegmentLists.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect("finds the segments of rules by their keys", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { byKeys } = yield* SegmentLists;
      const other = yield* createTesters;

      const { inProduction, inStaging, projectId, segment, ...created } =
        yield* createTesters;

      yield* segments.create({ ...testers, ...named("staff"), projectId });

      yield* segments.create({
        ...testers,
        ...named("press"),
        projectId: other.projectId,
      });

      yield* segments.saveConfig({
        ...created.segmentInProduction,
        config: withMembers("ada"),
        expectedRevision: 0,
      });

      const answers = yield* Effect.forEach(
        [inProduction, inStaging],
        ({ environmentId }) =>
          byKeys({
            environmentId,
            projectId,
            keys: ["testers", "press", "nobody"],
          }),
        { concurrency: 1 }
      );

      const { id, key, name } = segment;

      assert.deepStrictEqual(
        Arr.map(answers, Struct.pick(["segments", "total"])),
        [
          { segments: [{ id, key, name, revision: 1 }], total: 2 },
          { segments: [{ id, key, name, revision: 0 }], total: 2 },
        ]
      );
    })
  );

  it.effect("names nothing without access to the project", () =>
    Effect.gen(function* () {
      const { byKeys } = yield* SegmentLists;
      const { inProduction, projectId, segment } = yield* createTesters;
      const { environmentId } = inProduction;

      const refused = yield* outcomeOf(
        byKeys({ environmentId, projectId, keys: [segment.key] })
      ).pipe(
        Effect.provideService(Access, { roles: Effect.succeed(new Map()) })
      );

      assert.strictEqual(refused, "ProjectNotFound");
    })
  );
});
