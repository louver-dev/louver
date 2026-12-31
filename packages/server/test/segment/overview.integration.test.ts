import { assert } from "@effect/vitest";
import type { Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import { eq } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { onEachDatabase, onPostgres } from "#test/setup/databases.ts";
import { readWhileWriting } from "#test/setup/read-while-writing.ts";
import {
  Services,
  createTesters,
  named,
  serveFirst,
  serving,
  servingSegment,
  testers,
  withMembers,
} from "#test/setup/shop.ts";

const config = {
  excluded: [
    { keys: ["eve", "eve"], kind: "user" },
    { keys: ["eve"], kind: "user" },
  ],
  included: [
    { keys: ["ada", "ada", "eve"], kind: "user" },
    { keys: ["ada"], kind: "user" },
    { keys: ["ada", "eve"], kind: "company" },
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

onEachDatabase(Services, (it) => {
  it.effect("counts each key once and names the flags that use it", () =>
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
});

onPostgres(Services, (it) => {
  it.effect("the members and the uses are always from the same state", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const db = yield* Database;
      const { flagRevisions, segmentRevisions } = db.tables;

      const { inProduction, projectId, segmentInProduction } =
        yield* createTesters;

      const { environmentId } = inProduction;

      yield* serveFirst(inProduction, "on");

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

          const ofSegment = yield* db
            .update(segmentRevisions)
            .set({
              config: isUsed ? withMembers("ada") : withMembers(),
            })
            .where(eq(segmentRevisions.environmentId, environmentId))
            .returning();

          const ofFlag = yield* db
            .update(flagRevisions)
            .set({
              config: isUsed ? servingSegment("testers") : serving("on"),
            })
            .where(eq(flagRevisions.environmentId, environmentId))
            .returning();

          assert.deepStrictEqual([ofSegment.length, ofFlag.length], [1, 1]);
        })
      );
    })
  );
});
