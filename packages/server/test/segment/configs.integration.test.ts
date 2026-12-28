import { assert } from "@effect/vitest";
import { RevisionConflict } from "@louver/contracts/flag/config";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import { Actor } from "@louver/server/actor";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { onEachDatabase } from "../setup/databases.ts";
import { Services, createTesters, withMembers } from "../setup/shop.ts";

const empty = {
  config: { excluded: [], included: [], rules: [] },
  revision: 0,
};

onEachDatabase(Services, (it) => {
  it.effect("each environment has its own members", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { segmentInProduction, segmentInStaging } = yield* createTesters;

      const unsaved = yield* segments.getConfig(segmentInProduction);

      assert.deepStrictEqual(unsaved, empty);

      const saved = yield* segments.saveConfig({
        ...segmentInProduction,
        config: withMembers("ada"),
        expectedRevision: 0,
      });

      assert.deepStrictEqual(saved, {
        config: withMembers("ada"),
        revision: 1,
      });

      const current = yield* segments.getConfig(segmentInProduction);

      assert.deepStrictEqual(current, saved);

      const untouched = yield* segments.getConfig(segmentInStaging);

      assert.deepStrictEqual(untouched, empty);
    })
  );

  it.effect("the history shows who saved what, newest first and in pages", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { segmentInProduction, segmentInStaging } = yield* createTesters;

      const save = (
        ref: typeof segmentInProduction,
        expectedRevision: number
      ) =>
        segments.saveConfig({
          ...ref,
          config: withMembers(`user-${expectedRevision}`),
          expectedRevision,
        });

      yield* save(segmentInStaging, 0);

      yield* save(segmentInProduction, 0);

      yield* Effect.forEach(
        Arr.range(1, 21),
        (expected) => save(segmentInProduction, expected),
        { concurrency: 1 }
      ).pipe(Effect.provideService(Actor, "ann"));

      const first = yield* segments.history(segmentInProduction);

      const second = yield* segments.history({
        ...segmentInProduction,
        before: 3,
      });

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

  it.effect("large revisions come in shorter pages of at least two", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { segmentInProduction } = yield* createTesters;

      const large = withMembers(
        ...Arr.makeBy(50_000, (index) => `${index}-${Str.repeat("x", 30)}`)
      );

      yield* Effect.forEach(
        [withMembers("ada"), withMembers("ben"), large, large, large],
        (config, expectedRevision) =>
          segments.saveConfig({
            ...segmentInProduction,
            config,
            expectedRevision,
          }),
        { concurrency: 1 }
      );

      const first = yield* segments.history(segmentInProduction);

      const second = yield* segments.history({
        ...segmentInProduction,
        before: 4,
      });

      assert.deepStrictEqual(
        Arr.map(
          [first, second],
          Arr.map(({ revision }) => revision)
        ),
        [
          [5, 4],
          [3, 2, 1],
        ]
      );
    })
  );

  it.effect("an invalid or outdated change saves nothing", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { segmentInProduction } = yield* createTesters;

      const outdated = yield* segments
        .saveConfig({
          ...segmentInProduction,
          config: withMembers("ada"),
          expectedRevision: 1,
        })
        .pipe(Effect.flip);

      const invalid = yield* segments
        .saveConfig({
          ...segmentInProduction,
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

      const afterRefusals = yield* segments.getConfig(segmentInProduction);

      assert.deepStrictEqual(afterRefusals, empty);
    })
  );
});
