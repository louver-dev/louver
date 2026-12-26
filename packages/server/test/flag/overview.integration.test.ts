import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  editFlag,
  named,
  serving,
  servingSegment,
  testers,
} from "../setup/shop.ts";

onEachDatabase(Services, (it) => {
  it.effect("shows every flag in every environment of its project", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { flag, inProduction, inStaging, projectId } = yield* createShop;

      yield* createShop;

      yield* segments.create({ ...testers, projectId });

      const search = yield* flags.create({
        ...checkout,
        ...named("search"),
        projectId,
      });

      const config = {
        ...servingSegment("testers"),
        offVariant: "beta",
        targets: [
          { keys: ["ada", "bob"], kind: "user", variant: "off" },
          { keys: ["kiosk"], kind: "company", variant: "on" },
          { keys: [], kind: "device", variant: "on" },
        ],
      };

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
      });

      const startedAt = yield* DateTime.nowAsDate;

      yield* flags
        .saveConfig({ ...inProduction, config, expectedRevision: 1 })
        .pipe(Effect.provideService(Actor, "ann"));

      const overview = yield* flags.overview(projectId);
      const lastChange = overview[0]?.environments[0]?.lastChange;

      const unconfigured = ({ environmentId }: typeof inProduction) => ({
        ...Struct.pick(serving("on"), ["fallthrough", "offVariant"]),
        on: false,
        revision: 0,
        rules: 0,
        targets: 0,
        environmentId,
      });

      assert.deepStrictEqual(overview, [
        {
          ...flag,
          environments: [
            {
              ...Struct.pick(config, ["fallthrough", "offVariant", "on"]),
              environmentId: inProduction.environmentId,
              lastChange: {
                actorId: "ann",
                createdAt: lastChange?.createdAt ?? startedAt,
              },
              revision: 2,
              rules: 1,
              targets: 2,
            },
            unconfigured(inStaging),
          ],
        },
        {
          ...search,
          environments: [unconfigured(inProduction), unconfigured(inStaging)],
        },
      ]);

      assert.isAtLeast(Number(lastChange?.createdAt), Number(startedAt));
    })
  );

  it.effect("a project can have no flags and no environments", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const { inProduction, inStaging, flag, projectId } = yield* createShop;
      const { id: emptyId } = yield* createProject;

      yield* Effect.forEach(
        [inProduction, inStaging],
        (ref) => environments.delete(ref),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(yield* flags.overview(emptyId), []);

      assert.deepStrictEqual(yield* flags.overview(projectId), [
        { ...flag, environments: [] },
      ]);
    })
  );

  it.effect("a flag and its environments are always from the same state", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { transaction } = yield* Database;
      const { flag, inProduction, projectId } = yield* createShop;

      const changeBoth = Effect.gen(function* () {
        const { revision } = yield* flags.getConfig(inProduction);

        yield* flags.saveConfig({
          ...inProduction,
          config: serving("on"),
          expectedRevision: revision,
        });

        yield* editFlag(
          { flagId: flag.id, projectId },
          { tags: [String(revision)] }
        );
      }).pipe(transaction);

      const read = Effect.gen(function* () {
        const [row] = yield* flags.overview(projectId);
        const changes = row?.environments[0]?.revision ?? 0;

        assert.strictEqual(row?.revision, changes + 1);

        return changes;
      });

      yield* Effect.raceFirst(
        Effect.forever(changeBoth),
        Effect.repeat(read, { until: (changes) => changes >= 20 })
      );
    })
  );
});
