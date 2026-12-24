import { assert } from "@effect/vitest";
import type { EnvironmentId } from "@louver/contracts/id";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  named,
  newId,
  outcomeOf,
  serving,
  testers,
  withMembers,
} from "../setup/shop.ts";

const { clientSide, variants } = checkout;

const decodeRuleset = Schema.decodeUnknownEffect(RulesetSchema, {
  onExcessProperty: "error",
});

const currentRules = Effect.fnUntraced(function* (
  environmentId: EnvironmentId
) {
  const { changes } = yield* Rulesets;

  return yield* changes(environmentId).pipe(
    Stream.runHead,
    Effect.flatMap(Effect.fromOption)
  );
});

onEachDatabase(Services, (it) => {
  it.effect(
    "holds every flag of the project as its environment serves it",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const { inProduction, inStaging, projectId } = yield* createShop;

        yield* createShop;

        const { id: searchId } = yield* flags.create({
          ...checkout,
          ...named("search"),
          projectId,
        });

        yield* flags.saveConfig({
          ...inStaging,
          config: serving("beta"),
          expectedRevision: 0,
          flagId: searchId,
        });

        yield* flags.saveConfig({
          ...inStaging,
          config: serving("off"),
          expectedRevision: 0,
        });

        yield* flags.saveConfig({
          ...inProduction,
          config: serving("on"),
          expectedRevision: 0,
        });

        yield* flags.saveConfig({
          ...inProduction,
          config: serving("beta"),
          expectedRevision: 1,
        });

        const ruleset = yield* currentRules(inProduction.environmentId);
        const { checkout: configured, search } = ruleset.flags;

        assert.deepStrictEqual(yield* decodeRuleset(ruleset), {
          flags: {
            checkout: {
              ...serving("beta"),
              salt: configured?.salt ?? "",
              clientSide,
              variants,
            },
            search: {
              ...serving("on"),
              on: false,
              salt: search?.salt ?? "",
              clientSide,
              variants,
            },
          },
          segments: {},
          version: 5,
        });

        assert.notStrictEqual(configured?.salt, search?.salt);

        const staging = yield* currentRules(inStaging.environmentId);

        assert.deepStrictEqual(
          [
            staging.flags["checkout"]?.fallthrough,
            staging.flags["search"]?.fallthrough,
          ],
          [serving("off").fallthrough, serving("beta").fallthrough]
        );
      })
  );

  it.effect("tells an empty environment from a missing one", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { id: projectId } = yield* createProject;

      const { id } = yield* environments.create({
        ...named("production"),
        projectId,
      });

      const missing = EnvironmentIdSchema.make(yield* newId);

      assert.deepStrictEqual(yield* currentRules(id), {
        flags: {},
        segments: {},
        version: 1,
      });

      assert.strictEqual(
        yield* outcomeOf(currentRules(missing)),
        "EnvironmentNotFound"
      );
    })
  );

  it.effect("holds the segments with their members in the environment", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { inProduction, inStaging, projectId } = yield* createShop;
      const { environmentId } = inProduction;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      yield* segments.saveConfig({
        config: withMembers("ada"),
        expectedRevision: 0,
        environmentId,
        projectId,
        segmentId,
      });

      const { segments: inUse } = yield* currentRules(environmentId);
      const { segments: empty } = yield* currentRules(inStaging.environmentId);

      assert.deepStrictEqual(inUse, { testers: withMembers("ada") });

      assert.deepStrictEqual(empty, {
        testers: { excluded: [], included: [], rules: [] },
      });
    })
  );

  it.effect("the version always belongs to the configs next to it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const { environmentId } = inProduction;
      const { version: before } = yield* currentRules(environmentId);

      const saveAgain = Effect.gen(function* () {
        const { revision } = yield* flags.getConfig(inProduction);

        yield* flags.saveConfig({
          ...inProduction,
          config: {
            ...serving("on"),
            targets: [
              {
                keys: Arr.makeBy(revision + 1, String),
                kind: "user",
                variant: "beta",
              },
            ],
          },
          expectedRevision: revision,
        });
      });

      const seen = yield* Ref.make<ReadonlySet<number>>(new Set());

      const read = Effect.gen(function* () {
        const { flags: served, version } = yield* currentRules(environmentId);
        const saves = served["checkout"]?.targets[0]?.keys.length ?? 0;

        assert.strictEqual(version, before + saves);

        return yield* Ref.updateAndGet(seen, (earlier) =>
          new Set(earlier).add(saves)
        );
      });

      yield* Effect.raceFirst(
        Effect.forever(saveAgain),
        Effect.repeat(read, { until: ({ size }) => size === 20 })
      );
    })
  );

  it.effect("the version always belongs to the segments next to it", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { inProduction, projectId } = yield* createShop;
      const { environmentId } = inProduction;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const { version: before } = yield* currentRules(environmentId);
      const ref = { environmentId, projectId, segmentId };

      const saveAgain = Effect.gen(function* () {
        const { revision } = yield* segments.getConfig(ref);

        yield* segments.saveConfig({
          ...ref,
          config: withMembers(...Arr.makeBy(revision + 1, String)),
          expectedRevision: revision,
        });
      });

      const read = Effect.gen(function* () {
        const { segments: known, version } = yield* currentRules(environmentId);
        const saves = known["testers"]?.included[0]?.keys.length ?? 0;

        assert.strictEqual(version, before + saves);

        return saves;
      });

      yield* Effect.raceFirst(
        Effect.forever(saveAgain),
        Effect.repeat(read, { until: (saves) => saves >= 20 })
      );
    })
  );
});
