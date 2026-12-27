import { assert } from "@effect/vitest";
import { RevisionConflict } from "@louver/contracts/flag/config";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import { Actor } from "@louver/server/actor";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "../setup/databases.ts";
import { Services, createShop, testers, withMembers } from "../setup/shop.ts";

const createTesters = Effect.gen(function* () {
  const segments = yield* Segments;
  const { inProduction, inStaging, projectId } = yield* createShop;
  const { id: segmentId } = yield* segments.create({ ...testers, projectId });
  const ref = { projectId, segmentId };

  return {
    inProduction: { ...ref, environmentId: inProduction.environmentId },
    inStaging: { ...ref, environmentId: inStaging.environmentId },
  };
});

const empty = {
  config: { excluded: [], included: [], rules: [] },
  revision: 0,
};

onEachDatabase(Services, (it) => {
  it.effect("each environment has its own members", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { inProduction, inStaging } = yield* createTesters;

      const unsaved = yield* segments.getConfig(inProduction);

      assert.deepStrictEqual(unsaved, empty);

      const saved = yield* segments.saveConfig({
        ...inProduction,
        config: withMembers("ada"),
        expectedRevision: 0,
      });

      assert.deepStrictEqual(saved, {
        config: withMembers("ada"),
        revision: 1,
      });

      const current = yield* segments.getConfig(inProduction);

      assert.deepStrictEqual(current, saved);

      const untouched = yield* segments.getConfig(inStaging);

      assert.deepStrictEqual(untouched, empty);
    })
  );

  it.effect("the history shows who saved what, newest first and in pages", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { inProduction, inStaging } = yield* createTesters;

      const save = (ref: typeof inProduction, expectedRevision: number) =>
        segments.saveConfig({
          ...ref,
          config: withMembers(`user-${expectedRevision}`),
          expectedRevision,
        });

      yield* save(inStaging, 0);

      yield* save(inProduction, 0);

      yield* Effect.forEach(
        Arr.range(1, 21),
        (expected) => save(inProduction, expected),
        { concurrency: 1 }
      ).pipe(Effect.provideService(Actor, "ann"));

      const first = yield* segments.history(inProduction);
      const second = yield* segments.history({ ...inProduction, before: 3 });

      assert.lengthOf(first, 20);

      assert.deepStrictEqual(
        Arr.map([...first, ...second], ({ revision }) => revision),
        Arr.reverse(Arr.range(1, 22))
      );

      assert.deepStrictEqual(
        Arr.map(second, ({ actorId, config }) => ({ actorId, config })),
        [
          { actorId: "ann", config: withMembers("user-1") },
          { actorId: null, config: withMembers("user-0") },
        ]
      );
    })
  );

  it.effect("an invalid or outdated change saves nothing", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { inProduction } = yield* createTesters;

      const outdated = yield* segments
        .saveConfig({
          ...inProduction,
          config: withMembers("ada"),
          expectedRevision: 1,
        })
        .pipe(Effect.flip);

      const invalid = yield* segments
        .saveConfig({
          ...inProduction,
          config: withMembers("ada", ""),
          expectedRevision: 0,
        })
        .pipe(Effect.flip);

      assert.deepStrictEqual(
        outdated,
        new RevisionConflict({ currentRevision: 0 })
      );

      assert.deepStrictEqual(
        invalid,
        new InvalidConfig({
          issues: [
            {
              message: "Expected a value with a length of at least 1",
              path: ["included", 0, "keys", 1],
            },
          ],
        })
      );

      const afterRefusals = yield* segments.getConfig(inProduction);

      assert.deepStrictEqual(afterRefusals, empty);
    })
  );
});
