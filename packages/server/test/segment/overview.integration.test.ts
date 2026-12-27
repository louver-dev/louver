import { assert } from "@effect/vitest";
import type { Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { onEachDatabase, onPostgres } from "../setup/databases.ts";
import { readWhileWriting } from "../setup/read-while-writing.ts";
import {
  Services,
  createProject,
  createShop,
  named,
  serving,
  servingSegment,
  testers,
  withMembers,
} from "../setup/shop.ts";

const config = {
  excluded: [{ keys: ["eve"], kind: "user" }],
  included: [
    { keys: ["ada", "bob"], kind: "user" },
    { keys: ["kiosk"], kind: "company" },
  ],
  rules: [
    {
      conditions: [
        {
          attribute: "plan",
          kind: "user",
          negate: false,
          test: { operator: "in", values: ["beta"] },
          type: "attribute",
        },
      ],
    },
  ],
} satisfies Segment;

const createTesters = Effect.gen(function* () {
  const segments = yield* Segments;
  const shop = yield* createShop;
  const { inProduction, projectId } = shop;
  const segment = yield* segments.create({ ...testers, projectId });

  return {
    ...shop,
    segmentInProduction: {
      environmentId: inProduction.environmentId,
      segmentId: segment.id,
      projectId,
    },
    segment,
  };
});

onEachDatabase(Services, (it) => {
  it.effect("counts who is in a segment and names the flags that use it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;

      const other = yield* createTesters;

      const { inProduction, inStaging, projectId, segment, ...created } =
        yield* createTesters;

      const unused = yield* segments.create({
        ...testers,
        ...named("unused"),
        projectId,
      });

      const startedAt = yield* DateTime.nowAsDate;

      yield* segments
        .saveConfig({
          ...created.segmentInProduction,
          config,
          expectedRevision: 0,
        })
        .pipe(Effect.provideService(Actor, "ann"));

      yield* Effect.forEach(
        [inStaging, other.inProduction],
        (ref) =>
          flags.saveConfig({
            ...ref,
            config: servingSegment("testers"),
            expectedRevision: 0,
          }),
        { concurrency: 1 }
      );

      const overview = yield* segments.overview(projectId);
      const lastChange = overview[0]?.environments[0]?.lastChange;

      const unconfigured = ({ environmentId }: typeof inProduction) => ({
        environmentId,
        excluded: 0,
        included: 0,
        revision: 0,
        rules: 0,
      });

      assert.deepStrictEqual(overview, [
        {
          ...segment,
          environments: [
            {
              environmentId: inProduction.environmentId,
              excluded: 1,
              included: 3,
              lastChange: {
                actorId: "ann",
                createdAt: lastChange?.createdAt ?? startedAt,
              },
              revision: 1,
              rules: 1,
            },
            unconfigured(inStaging),
          ],
          uses: [
            {
              environmentId: inStaging.environmentId,
              flagId: inStaging.flagId,
            },
          ],
        },
        {
          ...unused,
          environments: [unconfigured(inProduction), unconfigured(inStaging)],
          uses: [],
        },
      ]);

      assert.isAtLeast(Number(lastChange?.createdAt), Number(startedAt));
    })
  );

  it.effect("a key counts once, and only as excluded if it is both", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { projectId, segmentInProduction } = yield* createTesters;

      yield* segments.saveConfig({
        ...segmentInProduction,
        config: {
          excluded: [
            { keys: ["eve", "eve"], kind: "user" },
            { keys: ["eve"], kind: "user" },
          ],
          included: [
            { keys: ["ada", "ada", "eve"], kind: "user" },
            { keys: ["ada"], kind: "user" },
            { keys: ["ada", "eve"], kind: "company" },
          ],
          rules: [],
        },
        expectedRevision: 0,
      });

      const [overview] = yield* segments.overview(projectId);
      const production = overview?.environments[0];

      assert.strictEqual(production?.excluded, 1);

      assert.strictEqual(production?.included, 3);
    })
  );

  it.effect("a project can have no segments", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { id: projectId } = yield* createProject;

      const ofEmptyProject = yield* segments.overview(projectId);

      assert.deepStrictEqual(ofEmptyProject, []);
    })
  );
});

onPostgres(Services, (it) => {
  it.effect("the members and the uses are always from the same state", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { tables, update } = yield* Database;

      const { inProduction, projectId, segmentInProduction } =
        yield* createTesters;

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 0,
      });

      yield* segments.saveConfig({
        ...segmentInProduction,
        config: withMembers(),
        expectedRevision: 0,
      });

      const read = Effect.gen(function* () {
        const [segment] = yield* segments.overview(projectId);

        assert.strictEqual(
          segment?.environments[0]?.included,
          segment?.uses.length
        );
      });

      yield* readWhileWriting(
        read,
        Effect.fnUntraced(function* (count) {
          const isUsed = count % 2 === 0;

          yield* update(tables.segmentRevisions).set({
            config: isUsed ? withMembers("ada") : withMembers(),
          });

          yield* update(tables.flagRevisions).set({
            config: isUsed ? servingSegment("testers") : serving("on"),
          });
        })
      );
    })
  );
});
