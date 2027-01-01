import { assert } from "@effect/vitest";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { Access } from "@louver/server/access";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";

import { SegmentUses } from "#server/flag/segment-uses.ts";
import { withoutRole } from "#test/flag/without-role.ts";
import { onSqlite } from "#test/setup/databases.ts";
import { readWhileWriting } from "#test/setup/read-while-writing.ts";
import {
  Services,
  checkout,
  createTesters,
  named,
  newId,
  outcomeOf,
  serving,
  servingSegment,
} from "#test/setup/shop.ts";

const foundPlaces = Effect.fnUntraced(function* (
  question: Parameters<SegmentUses["Service"]["find"]>[0]
) {
  const { find } = yield* SegmentUses;

  const answer = yield* find(question);

  return yield* Predicate.isTagged(answer, "Uses")
    ? Effect.succeed(answer)
    : Effect.die("The uses are still the same");
});

const createUses = Effect.gen(function* () {
  const flags = yield* Flags;
  const testers = yield* createTesters;
  const { flag, inProduction, inStaging, projectId, segment } = testers;
  const search = { ...checkout, ...named("search"), projectId };
  const second = yield* flags.create(search);
  const config = servingSegment(segment.key);

  yield* Effect.forEach(
    [
      { ...inProduction, config },
      { ...inStaging, config },
      { ...inProduction, config: { ...config, on: false }, flagId: second.id },
    ],
    (input) => flags.saveConfig({ ...input, expectedRevision: 0 }),
    { concurrency: 1 }
  );

  return {
    ...testers,
    first: { ...Struct.pick(flag, ["id", "key", "name"]), state: "partial" },
    question: { projectId, onlyOn: false, rows: 50, segmentId: segment.id },
    second: { ...Struct.pick(second, ["id", "key", "name"]), state: "off" },
  };
});

const WithUses = SegmentUses.layer.pipe(Layer.provideMerge(Services));

onSqlite(WithUses, (it) => {
  it.effect("finds the flags in each environment and counts them all", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { find } = yield* SegmentUses;

      const { first, inProduction, inStaging, question, second } =
        yield* createUses;

      const { environmentId } = inProduction;
      const { environmentId: stagingId } = inStaging;
      const all = yield* foundPlaces(question);

      assert.deepStrictEqual<unknown>(all.places, [
        { environmentId, count: 2, flags: [first, second], total: 2 },
        { count: 1, environmentId: stagingId, flags: [first], total: 1 },
      ]);

      const part = yield* foundPlaces({ ...question, environmentId, rows: 1 });

      assert.deepStrictEqual<unknown>(part.places, [
        { environmentId, count: 2, flags: [first], total: 2 },
      ]);

      const found = yield* foundPlaces({ ...question, query: second.key });

      assert.deepStrictEqual<unknown>(found.places, [
        { environmentId, count: 1, flags: [second], total: 2 },
        { count: 0, environmentId: stagingId, flags: [], total: 1 },
      ]);

      const active = yield* foundPlaces({
        ...question,
        environmentId,
        onlyOn: true,
      });

      assert.deepStrictEqual<unknown>(active.places, [
        { environmentId, count: 1, flags: [first], total: 1 },
      ]);

      yield* flags.create({ ...checkout, ...named("new"), ...inProduction });

      const same = yield* find({ ...question, known: all.digest });

      assert.strictEqual(same._tag, "Same");

      assert.notStrictEqual(same.version, all.version);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 1,
      });

      const saved = yield* foundPlaces({ ...question, known: all.digest });

      assert.deepStrictEqual<unknown>(saved.places, [
        { environmentId, count: 1, flags: [second], total: 1 },
        { count: 1, environmentId: stagingId, flags: [first], total: 1 },
      ]);
    })
  );

  it.effect("a save between two reads never mixes the old and the new", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction, question, segment } = yield* createUses;
      const { environmentId } = inProduction;
      const used = { ...servingSegment(segment.key), on: false };

      const read = Effect.gen(function* () {
        const { places } = yield* foundPlaces({
          ...question,
          environmentId,
          onlyOn: true,
        });

        assert.deepStrictEqual(places, []);
      });

      yield* readWhileWriting(read, (expectedRevision) =>
        flags.saveConfig({
          ...inProduction,
          config: expectedRevision % 2 === 1 ? used : serving("on"),
          expectedRevision,
        })
      );
    })
  );

  it.effect.each([
    { place: 2, when: "after the segments are read" },
    { place: 3, when: "right before the flags are read" },
    { place: 4, when: "after the flags are read" },
  ])("a save $when is in the answer", ({ place }) =>
    Effect.gen(function* () {
      const db = yield* Database;
      const flags = yield* Flags;
      const { inProduction, projectId, segment } = yield* createTesters;
      const places = yield* Ref.make(0);

      const save = (config: FlagConfig, expectedRevision: number) =>
        flags
          .saveConfig({ ...inProduction, config, expectedRevision })
          .pipe(Effect.orDie);

      const saveAtPlace = Ref.updateAndGet(places, Num.increment).pipe(
        Effect.flatMap((current) =>
          Effect.when(save(serving("on"), 1), Effect.succeed(current === place))
        )
      );

      const Interrupted = Layer.succeed(Database, {
        ...db,
        snapshot: (queries) =>
          saveAtPlace.pipe(
            Effect.andThen(db.snapshot(queries)),
            Effect.tap(saveAtPlace)
          ),
      });

      yield* save(servingSegment(segment.key), 0);

      const uses = yield* foundPlaces({
        projectId,
        onlyOn: false,
        rows: 50,
        segmentId: segment.id,
      }).pipe(
        Effect.provide(SegmentUses.layer.pipe(Layer.provide(Interrupted)), {
          local: true,
        })
      );

      assert.deepStrictEqual(uses.places, []);
    })
  );

  it.effect("a refused deletion counts all uses and names the first ones", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, projectId, segment } = yield* createTesters;

      yield* Effect.forEach(
        Arr.range(1, 101),
        Effect.fnUntraced(function* (number) {
          const details = { ...checkout, ...named(`flag-${number}`) };
          const { id: flagId } = yield* flags.create({ ...details, projectId });

          yield* flags.saveConfig({
            ...inProduction,
            flagId,
            config: servingSegment(segment.key),
            expectedRevision: 0,
          });
        }),
        { concurrency: 1 }
      );

      const refused = yield* segments
        .delete({ projectId, segmentId: segment.id })
        .pipe(
          Effect.as([]),
          Effect.catchTag("SegmentInUse", ({ total, uses }) =>
            Effect.succeed([total, uses.length])
          )
        );

      assert.deepStrictEqual(refused, [101, 100]);
    })
  );

  it.effect("everybody with a role sees the uses, and nobody else", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { find } = yield* SegmentUses;
      const { inProduction, projectId, question } = yield* createUses;

      yield* environments.setAdminsOnly({
        ...Struct.pick(inProduction, ["environmentId", "projectId"]),
        adminsOnly: true,
      });

      const { digest, places } = yield* foundPlaces(question).pipe(
        Effect.provideService(Access, {
          roles: Effect.succeed(new Map([[projectId, "viewer" as const]])),
        })
      );

      assert.deepStrictEqual(
        Arr.map(places, ({ count }) => count),
        [2, 1]
      );

      const id = yield* newId;
      const unknownId = SegmentIdSchema.make(id);

      const refused = yield* Effect.all(
        [
          outcomeOf(find(question)),
          outcomeOf(find({ ...question, known: digest })),
          outcomeOf(find({ ...question, segmentId: unknownId })),
        ],
        { concurrency: 1 }
      ).pipe(withoutRole);

      assert.deepStrictEqual(refused, Arr.replicate("ProjectNotFound", 3));
    })
  );
});
