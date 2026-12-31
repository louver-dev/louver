import { assert } from "@effect/vitest";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { Access } from "@louver/server/access";
import { SegmentLists } from "@louver/server/segment-lists";
import { Segments } from "@louver/server/segments";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { onEachDatabase } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  newId,
  outcomeOf,
  testers,
} from "#test/setup/shop.ts";

onEachDatabase(SegmentLists.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect(
    "tells a member which segments and environments a project has",
    () =>
      Effect.gen(function* () {
        const segments = yield* Segments;
        const { existing } = yield* SegmentLists;
        const { inProduction, projectId } = yield* createShop;
        const other = yield* createShop;
        const { environmentId } = inProduction;

        const own = yield* segments.create({ ...testers, projectId });

        const foreign = yield* segments.create({
          ...testers,
          projectId: other.projectId,
        });

        const segmentId = yield* Effect.map(newId, (id) =>
          SegmentIdSchema.make(id)
        );

        const missingEnvironment = yield* Effect.map(newId, (id) =>
          EnvironmentIdSchema.make(id)
        );

        const place = { environmentId, segmentId: own.id };

        const question = {
          places: [
            { ...place, segmentId },
            { ...place, segmentId: foreign.id },
            { ...place, environmentId: missingEnvironment },
            { ...place, environmentId: other.inProduction.environmentId },
            place,
          ],
          projectId,
        };

        const found = yield* existing(question);

        const refused = yield* outcomeOf(existing(question)).pipe(
          Effect.provideService(Access, { roles: Effect.succeed(new Map()) })
        );

        assert.deepStrictEqual(found, [place]);

        assert.strictEqual(refused, "ProjectNotFound");
      })
  );
});
