import { assert } from "@effect/vitest";
import type { EnvironmentId } from "@louver/contracts/id";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import { Database } from "@louver/db/database";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { onEachDatabase, onPostgres } from "../setup/databases.ts";
import { readWhileWriting } from "../setup/read-while-writing.ts";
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

        const decoded = yield* decodeRuleset(ruleset);

        assert.deepStrictEqual(decoded, {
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

      const missing = yield* Effect.map(newId, (uuid) =>
        EnvironmentIdSchema.make(uuid)
      );

      const ofEmpty = yield* currentRules(id);

      assert.deepStrictEqual(ofEmpty, {
        flags: {},
        segments: {},
        version: 1,
      });

      const ofMissing = yield* outcomeOf(currentRules(missing));

      assert.strictEqual(ofMissing, "EnvironmentNotFound");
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
});

onPostgres(Services, (it) => {
  it.effect("the version always belongs to the rules next to it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { tables, update } = yield* Database;
      const { inProduction, projectId } = yield* createShop;
      const { environmentId } = inProduction;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 0,
      });

      yield* segments.saveConfig({
        config: withMembers(),
        expectedRevision: 0,
        environmentId,
        projectId,
        segmentId,
      });

      const read = Effect.gen(function* () {
        const rules = yield* currentRules(environmentId);

        assert.deepStrictEqual(
          [
            rules.flags["checkout"]?.targets[0]?.keys,
            rules.segments["testers"]?.included[0]?.keys,
          ],
          [[String(rules.version)], [String(rules.version)]]
        );
      });

      yield* readWhileWriting(
        read,
        Effect.fnUntraced(function* (version) {
          const keys = [String(version)];

          yield* update(tables.environments).set({ version });

          yield* update(tables.flagRevisions).set({
            config: {
              ...serving("on"),
              targets: [{ kind: "user", variant: "beta", keys }],
            },
          });

          yield* update(tables.segmentRevisions).set({
            config: withMembers(...keys),
          });
        })
      );
    })
  );
});
