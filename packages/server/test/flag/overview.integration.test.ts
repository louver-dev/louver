import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { onEachDatabase, onPostgres } from "../setup/databases.ts";
import { readWhileWriting } from "../setup/read-while-writing.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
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

      const ofEmptyProject = yield* flags.overview(emptyId);

      assert.deepStrictEqual(ofEmptyProject, []);

      const withoutEnvironments = yield* flags.overview(projectId);

      assert.deepStrictEqual(withoutEnvironments, [
        { ...flag, environments: [] },
      ]);
    })
  );
});

onPostgres(Services, (it) => {
  it.effect("a flag and its environments are always from the same state", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { tables, update } = yield* Database;
      const { inProduction, projectId } = yield* createShop;

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 0,
      });

      const read = Effect.gen(function* () {
        const [flag] = yield* flags.overview(projectId);

        assert.strictEqual(
          flag?.tags[0],
          flag?.environments[0]?.lastChange?.actorId
        );
      });

      yield* readWhileWriting(
        read,
        Effect.fnUntraced(function* (count) {
          yield* update(tables.flags).set({ tags: [String(count)] });

          yield* update(tables.flagRevisions).set({ actorId: String(count) });
        })
      );
    })
  );
});
