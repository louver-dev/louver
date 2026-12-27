import { assert } from "@effect/vitest";
import { RevisionConflict } from "@louver/contracts/flag/config";
import { ProjectIdSchema } from "@louver/contracts/id";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  createShop,
  named,
  newId,
  outcomeOf,
  serving,
  servingSegment,
  testers,
  withMembers,
} from "../setup/shop.ts";

onEachDatabase(Services, (it) => {
  it.effect("creates, updates and deletes one segment of a project", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { projectId } = yield* createShop;
      const segment = yield* segments.create({ ...testers, projectId });
      const ref = { projectId, segmentId: segment.id };

      const staff = yield* segments.create({
        ...testers,
        ...named("staff"),
        projectId,
      });

      const duplicate = yield* outcomeOf(
        segments.create({ ...testers, projectId })
      );

      assert.strictEqual(duplicate, "KeyTaken");

      const bothSegments = yield* segments.list(projectId);

      assert.deepStrictEqual(bothSegments, [segment, staff]);

      const changes = {
        description: DescriptionSchema.make(""),
        name: NameSchema.make("Beta testers"),
      };

      const edit = { ...ref, ...changes, expectedRevision: segment.revision };
      const changed = yield* segments.update(edit);

      assert.deepStrictEqual(changed, { ...segment, ...changes, revision: 2 });

      const conflict = yield* Effect.flip(
        segments.update({ ...edit, ...testers })
      );

      assert.deepStrictEqual(
        conflict,
        new RevisionConflict({ currentRevision: 2 })
      );

      const stored = yield* segments.get(ref);

      assert.deepStrictEqual(stored, changed);

      yield* segments.delete(ref);

      const afterDeletion = yield* segments.list(projectId);

      assert.deepStrictEqual(afterDeletion, [staff]);
    })
  );

  it.effect("segments of another project or environment are not found", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { inProduction, projectId } = yield* createShop;
      const other = yield* createShop;
      const { environmentId } = inProduction;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId: other.projectId,
      });

      const outcomes = (ref: Parameters<(typeof segments)["getConfig"]>[0]) => [
        outcomeOf(segments.getConfig(ref)),
        outcomeOf(segments.history(ref)),
        outcomeOf(
          segments.saveConfig({
            ...ref,
            config: withMembers("ada"),
            expectedRevision: 0,
          })
        ),
      ];

      const foreign = { projectId, segmentId };

      const fromOtherProject = yield* Effect.all(
        [
          outcomeOf(segments.get(foreign)),
          outcomeOf(
            segments.update({ ...foreign, ...testers, expectedRevision: 1 })
          ),
          outcomeOf(segments.delete(foreign)),
          ...outcomes({ ...foreign, environmentId }),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        fromOtherProject,
        Arr.makeBy(6, () => "SegmentNotFound")
      );

      const inOtherEnvironment = yield* Effect.all(
        outcomes({ projectId: other.projectId, environmentId, segmentId }),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        inOtherEnvironment,
        Arr.makeBy(3, () => "EnvironmentNotFound")
      );

      const missingId = yield* Effect.map(newId, (id) =>
        ProjectIdSchema.make(id)
      );

      const inMissingProject = yield* outcomeOf(segments.list(missingId));

      assert.strictEqual(inMissingProject, "ProjectNotFound");
    })
  );

  it.effect("a segment that a flag uses cannot be deleted", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, inStaging, projectId } = yield* createShop;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const remove = segments.delete({ projectId, segmentId });

      const save = (
        ref: typeof inProduction,
        expectedRevision: number,
        config: Parameters<(typeof flags)["saveConfig"]>[0]["config"]
      ) => flags.saveConfig({ ...ref, config, expectedRevision });

      yield* save(inStaging, 0, servingSegment("testers"));

      yield* save(inProduction, 0, servingSegment("testers"));

      yield* save(inProduction, 1, serving("on"));

      const uses = yield* remove.pipe(
        Effect.catchTag("SegmentInUse", (error) => Effect.succeed(error.uses))
      );

      assert.deepStrictEqual(uses, [
        { environmentId: inStaging.environmentId, flagId: inStaging.flagId },
      ]);

      yield* save(inStaging, 1, serving("on"));

      yield* remove;

      const withDeletedSegment = yield* outcomeOf(
        save(inStaging, 2, servingSegment("testers"))
      );

      assert.strictEqual(withDeletedSegment, "InvalidConfig");
    })
  );
});
