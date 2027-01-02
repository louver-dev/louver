import { assert } from "@effect/vitest";
import { RevisionConflict } from "@louver/contracts/flag/config";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createTesters,
  named,
  saveTwoPages,
  testers,
  withMembers,
} from "#test/setup/shop.ts";

const empty = {
  config: { excluded: [], included: [], rules: [] },
  revision: 0,
};

onSqlite(Services, (it) => {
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

  it.effect("the history has only the members of one segment", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { segmentInProduction } = yield* createTesters;

      const staff = yield* segments.create({
        ...testers,
        ...named("staff"),
        projectId: segmentInProduction.projectId,
      });

      const save = (segmentId: typeof staff.id, member: string) =>
        segments.saveConfig({
          ...segmentInProduction,
          config: withMembers(member),
          expectedRevision: 0,
          segmentId,
        });

      yield* save(segmentInProduction.segmentId, "ada");

      yield* save(staff.id, "ben");

      const history = yield* segments.history(segmentInProduction);

      assert.deepStrictEqual(
        Arr.map(history, ({ config }) => config),
        [withMembers("ada")]
      );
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

      yield* saveTwoPages(
        { other: segmentInStaging, place: segmentInProduction },
        save
      );

      const newest = yield* segments.history(segmentInProduction);

      const oldest = yield* segments.history({
        ...segmentInProduction,
        before: 3,
      });

      assert.lengthOf(newest, 20);

      assert.deepStrictEqual(
        Arr.map([...newest, ...oldest], ({ config }) => config),
        Arr.reverse(Arr.makeBy(22, (index) => withMembers(`user-${index}`)))
      );

      assert.deepStrictEqual(
        Arr.map(oldest, ({ actorId }) => actorId),
        ["ann", null]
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
