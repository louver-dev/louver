import { assert } from "@effect/vitest";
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
  editFlag,
  outcomeOf,
  serving,
  testers,
  withMembers,
} from "../../setup/shop.ts";
import { versionsOf } from "../../setup/versions.ts";

onEachDatabase(Services, (it) => {
  it.effect("no change of the rules keeps the version", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { changes } = yield* Rulesets;
      const { inProduction, projectId } = yield* createShop;
      const { environmentId } = inProduction;
      const flagRef = { flagId: inProduction.flagId, projectId };

      const currentVersion = changes(environmentId).pipe(
        Stream.runHead,
        Effect.flatMap(Effect.fromOption),
        Effect.map(({ version }) => version)
      );

      const versionAfter = <A, E, R>(change: Effect.Effect<A, E, R>) =>
        Effect.andThen(change, currentVersion);

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const segmentRef = { projectId, segmentId };
      const first = yield* currentVersion;

      const versions = yield* Effect.all(
        [
          versionAfter(
            segments.saveConfig({
              ...segmentRef,
              config: withMembers("ada"),
              environmentId,
              expectedRevision: 0,
            })
          ),
          versionAfter(
            flags.saveConfig({
              ...inProduction,
              config: serving("beta"),
              expectedRevision: 0,
            })
          ),
          versionAfter(editFlag(flagRef, { clientSide: true })),
          versionAfter(
            editFlag(flagRef, {
              variants: [...checkout.variants, { id: "new", value: 1 }],
            })
          ),
          versionAfter(
            editFlag(flagRef, { defaultVariants: { off: "beta", on: "on" } })
          ),
          versionAfter(segments.delete(segmentRef)),
          versionAfter(segments.create({ ...testers, projectId })),
          versionAfter(flags.delete(flagRef)),
          versionAfter(flags.create({ ...checkout, projectId })),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        versions,
        Arr.map(versions, (_, index) => first + index + 1)
      );
    })
  );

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

      assert.deepStrictEqual(yield* Ref.get(seen), [2, 3, 4]);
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

      assert.strictEqual(
        yield* Effect.timeout(Queue.take(versions), "10 seconds"),
        first + 1
      );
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

      assert.strictEqual(
        yield* changes(environmentId).pipe(
          Stream.runHead,
          outcomeOf,
          Effect.timeout("10 seconds")
        ),
        "EnvironmentNotFound"
      );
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

      assert.strictEqual(yield* Queue.take(seen), first + 5);
    })
  );
});
