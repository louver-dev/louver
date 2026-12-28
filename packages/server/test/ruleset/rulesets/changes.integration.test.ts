import { assert } from "@effect/vitest";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { Database } from "@louver/db/database";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { onEachDatabase } from "../../setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  createTesters,
  named,
  outcomeOf,
  serving,
  withMembers,
} from "../../setup/shop.ts";
import { versionsOf } from "../../setup/versions.ts";

onEachDatabase(Services, (it) => {
  it.effect("follows an environment until it is deleted", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const rulesets = yield* Rulesets;
      const { flag, inProduction, inStaging, projectId } = yield* createShop;
      const { environmentId } = inProduction;
      const save = { config: serving("beta"), expectedRevision: 0 };
      const seen = yield* Ref.make<readonly number[]>([]);

      const nextWrites = new Map<number, Effect.Effect<unknown, unknown>>([
        [
          2,
          Effect.andThen(
            flags.saveConfig({ ...inStaging, ...save }),
            flags.saveConfig({ ...inProduction, ...save })
          ),
        ],
        [3, flags.delete({ flagId: flag.id, projectId })],
        [4, environments.delete({ environmentId, projectId })],
      ]);

      const outcome = yield* rulesets.changes(environmentId).pipe(
        Stream.tap(({ version }) =>
          Ref.update(seen, (earlier) => [...earlier, version])
        ),
        Stream.runForEach(
          ({ version }) =>
            nextWrites.get(version)?.pipe(Effect.orDie) ?? Effect.void
        ),
        outcomeOf,
        Effect.timeout("10 seconds")
      );

      assert.strictEqual(outcome, "EnvironmentNotFound");

      const seenVersions = yield* Ref.get(seen);

      assert.deepStrictEqual(seenVersions, [2, 3, 4]);
    })
  );

  it.effect("ends with the project of the environment", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const rulesets = yield* Rulesets;
      const { inProduction, projectId } = yield* createShop;

      const outcome = yield* rulesets.changes(inProduction.environmentId).pipe(
        Stream.runForEach(() => projects.delete(projectId)),
        outcomeOf,
        Effect.timeout("10 seconds")
      );

      assert.strictEqual(outcome, "EnvironmentNotFound");
    })
  );

  it.effect("a reader that starts in a transaction outlives it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { transaction } = yield* Database;
      const { inProduction } = yield* createShop;

      const versions = yield* transaction(
        versionsOf(inProduction.environmentId)
      );

      const first = yield* Queue.take(versions);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      const next = yield* Effect.timeout(Queue.take(versions), "10 seconds");

      assert.strictEqual(next, first + 1);
    })
  );

  it.effect("a late reader never sees a deleted environment", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { changes } = yield* Rulesets;
      const { inStaging, projectId } = yield* createShop;
      const { environmentId } = inStaging;
      const isStuck = yield* Deferred.make();

      yield* changes(environmentId).pipe(
        Stream.runForEach(() =>
          Deferred.succeed(isStuck, undefined).pipe(
            Effect.andThen(Effect.never)
          )
        ),
        Effect.forkScoped
      );

      yield* Deferred.await(isStuck);

      const deletion = yield* changes(environmentId).pipe(
        Stream.runDrain,
        outcomeOf,
        Effect.forkScoped
      );

      yield* environments.delete({ environmentId, projectId });

      yield* Fiber.join(deletion).pipe(Effect.timeout("10 seconds"));

      const lateOutcome = yield* changes(environmentId).pipe(
        Stream.runHead,
        outcomeOf,
        Effect.timeout("10 seconds")
      );

      assert.strictEqual(lateOutcome, "EnvironmentNotFound");
    })
  );

  it.effect("a slow reader skips to the newest", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { changes } = yield* Rulesets;
      const { inProduction } = yield* createShop;
      const { environmentId } = inProduction;
      const isFast = yield* Deferred.make();
      const seen = yield* Queue.unbounded<number>();

      yield* changes(environmentId).pipe(
        Stream.runForEach(({ version }) =>
          Effect.andThen(Queue.offer(seen, version), Deferred.await(isFast))
        ),
        Effect.forkScoped
      );

      const first = yield* Queue.take(seen);
      const versions = yield* versionsOf(environmentId);

      yield* Queue.take(versions);

      yield* Effect.forEach(
        Arr.range(0, 4),
        (expectedRevision) =>
          flags
            .saveConfig({
              ...inProduction,
              config: serving("on"),
              expectedRevision,
            })
            .pipe(
              Effect.andThen(Queue.take(versions)),
              Effect.timeout("10 seconds")
            ),
        { concurrency: 1 }
      );

      yield* Deferred.succeed(isFast, undefined);

      const newest = yield* Queue.take(seen);

      assert.strictEqual(newest, first + 5);
    })
  );

  it.effect("what did not change stays the same object", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { changes } = yield* Rulesets;
      const segments = yield* Segments;

      const { inProduction, projectId, segmentInProduction } =
        yield* createTesters;

      const saveTesters = (expectedRevision: number) =>
        segments.saveConfig({
          ...segmentInProduction,
          config: withMembers("ada"),
          expectedRevision,
        });

      const seen = yield* Queue.unbounded<Ruleset>();

      yield* flags.create({ ...checkout, ...named("search"), projectId });

      yield* saveTesters(0);

      yield* changes(inProduction.environmentId).pipe(
        Stream.runForEach((ruleset) => Queue.offer(seen, ruleset)),
        Effect.forkScoped
      );

      const before = yield* Queue.take(seen);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      yield* Effect.timeout(Queue.take(seen), "10 seconds");

      yield* saveTesters(1);

      const after = yield* Effect.timeout(Queue.take(seen), "10 seconds");

      assert.notDeepEqual(after.flags["checkout"], before.flags["checkout"]);

      assert.strictEqual(after.flags["search"], before.flags["search"]);

      assert.strictEqual(after.segments["testers"], before.segments["testers"]);
    })
  );
});
