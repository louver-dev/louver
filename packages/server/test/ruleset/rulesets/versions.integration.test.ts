import { assert } from "@effect/vitest";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { onEachDatabase } from "../../setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  editFlag,
  named,
  serving,
  testers,
  withMembers,
} from "../../setup/shop.ts";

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

  it.effect("what did not change stays the same object", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { changes } = yield* Rulesets;
      const { inProduction, projectId } = yield* createShop;
      const seen = yield* Queue.unbounded<Ruleset>();

      yield* flags.create({ ...checkout, ...named("search"), projectId });

      yield* segments.create({ ...testers, projectId });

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

      const after = yield* Effect.timeout(Queue.take(seen), "10 seconds");

      assert.notDeepEqual(after.flags["checkout"], before.flags["checkout"]);

      assert.strictEqual(after.flags["search"], before.flags["search"]);

      assert.strictEqual(after.segments["testers"], before.segments["testers"]);
    })
  );
});
