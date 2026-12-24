import { assert } from "@effect/vitest";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { RulesetSchema } from "@louver/contracts/ruleset";
import { PostgresServer } from "@louver/db/test-postgres";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import * as EffectArray from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { onEachDatabase, onPostgres } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  named,
  newId,
  outcomeOf,
  serving,
} from "../setup/shop.ts";

const { clientSide, variants } = checkout;

const decodeRuleset = Schema.decodeUnknownEffect(RulesetSchema, {
  onExcessProperty: "error",
});

onEachDatabase(Services, (it) => {
  it.effect(
    "holds every flag of the project as its environment serves it",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const rulesets = yield* Rulesets;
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

        const ruleset = yield* rulesets.get(inProduction.environmentId);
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

        const staging = yield* rulesets.get(inStaging.environmentId);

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
      const rulesets = yield* Rulesets;
      const { id: projectId } = yield* createProject;

      const { id } = yield* environments.create({
        ...named("production"),
        projectId,
      });

      const missing = EnvironmentIdSchema.make(yield* newId);

      assert.deepStrictEqual(yield* rulesets.get(id), {
        flags: {},
        segments: {},
        version: 1,
      });
      assert.strictEqual(
        yield* outcomeOf(rulesets.get(missing)),
        "EnvironmentNotFound"
      );
    })
  );

  it.effect("the version always belongs to the configs next to it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const rulesets = yield* Rulesets;
      const { inProduction } = yield* createShop;
      const { environmentId } = inProduction;
      const { version: before } = yield* rulesets.get(environmentId);

      const saveAgain = Effect.gen(function* () {
        const { revision } = yield* flags.getConfig(inProduction);

        yield* flags.saveConfig({
          ...inProduction,
          config: {
            ...serving("on"),
            targets: [
              {
                keys: EffectArray.makeBy(revision + 1, String),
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
        const { flags: served, version } = yield* rulesets.get(environmentId);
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
});

onPostgres(Services, (it) => {
  it.effect(
    "holds the last revision however Postgres joins",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const rulesets = yield* Rulesets;
        const { execute } = yield* PostgresServer;
        const { inProduction, projectId } = yield* createShop;

        const others = yield* Effect.forEach(
          ["a", "b", "c", "d", "e", "f", "g"],
          (key) => flags.create({ ...checkout, ...named(key), projectId }),
          { concurrency: 1 }
        );

        const saves = EffectArray.cartesian(EffectArray.range(0, 20), [
          inProduction.flagId,
          ...others.map(({ id }) => id),
        ]);

        yield* Effect.forEach(
          saves,
          ([expectedRevision, flagId]) =>
            flags.saveConfig({
              ...inProduction,
              config: serving(expectedRevision === 20 ? "beta" : "on"),
              expectedRevision,
              flagId,
            }),
          { concurrency: 1 }
        );
        yield* execute("postgres", "ANALYZE");

        const ruleset = yield* rulesets.get(inProduction.environmentId);

        assert.deepStrictEqual(
          Object.values(ruleset.flags).map(({ fallthrough }) => fallthrough),
          EffectArray.makeBy(8, () => serving("beta").fallthrough)
        );
      }),
    30_000
  );
});
