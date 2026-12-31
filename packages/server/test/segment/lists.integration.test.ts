import { assert } from "@effect/vitest";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import type { ProjectIdSchema } from "@louver/contracts/id";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { Access } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";

import { SegmentLists } from "#server/segment/lists.ts";
import { onEachDatabase } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  createTesters,
  named,
  newId,
  newUser,
  oneName,
  outcomeOf,
  serving,
  servingSegment,
  testers,
  withMembers,
} from "#test/setup/shop.ts";

const everythingIn = (
  { environmentId }: Effect.Success<typeof createShop>["inProduction"],
  projectId: typeof ProjectIdSchema.Type
) =>
  ({
    environmentId,
    projectId,
    language: "en",
    query: "",
    rows: 50,
  }) as const;

const askFor = Effect.fnUntraced(function* (
  question: Parameters<SegmentLists["Service"]["page"]>[0]
) {
  const { page } = yield* SegmentLists;

  const answer = yield* page(question);

  return yield* Predicate.isTagged(answer, "Page")
    ? Effect.succeed(answer)
    : Effect.die("The page is still the same");
});

const WithLists = SegmentLists.layer.pipe(Layer.provideMerge(Services));

onEachDatabase(WithLists, (it) => {
  it.effect("a page is never older than the last change", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;

      const { inProduction, inStaging, projectId, segment, ...created } =
        yield* createTesters;

      const question = everythingIn(inProduction, projectId);
      const before = yield* askFor(question);

      yield* segments.saveConfig({
        ...created.segmentInProduction,
        config: withMembers("ada", "bob"),
        expectedRevision: 0,
      });

      yield* Effect.forEach(
        [inProduction, inStaging],
        (place) =>
          flags.saveConfig({
            ...place,
            config: servingSegment("testers"),
            expectedRevision: 0,
          }),
        { concurrency: 1 }
      );

      const after = yield* askFor(question);

      const partsOf = ({ rows }: typeof after) =>
        Arr.map(rows, ({ id, included, uses }) => ({ id, included, uses }));

      assert.deepStrictEqual(
        [partsOf(before), partsOf(after)],
        [
          [{ id: segment.id, included: 0, uses: 0 }],
          [{ id: segment.id, included: 2, uses: 1 }],
        ]
      );
    })
  );

  it.effect("a page has the names that people have now", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;

      const { inProduction, projectId, segmentInProduction } =
        yield* createTesters;

      const question = everythingIn(inProduction, projectId);
      const userId = yield* newUser;
      const name = yield* Ref.make("Lena");

      yield* segments
        .saveConfig({
          ...segmentInProduction,
          config: withMembers("ada"),
          expectedRevision: 0,
        })
        .pipe(Effect.provideService(Actor, userId));

      const changedBy = yield* Effect.gen(function* () {
        const first = yield* askFor(question);

        yield* Ref.set(name, "Lena Hofmann");

        const second = yield* askFor({ ...question, known: first.digest });

        return Arr.map([first, second], ({ rows }) =>
          Arr.map(rows, Struct.get("changedBy"))
        );
      }).pipe(
        Effect.provide(SegmentLists.layer.pipe(Layer.provide(oneName(name))), {
          local: true,
        })
      );

      assert.deepStrictEqual(changedBy, [
        [Option.some("Lena")],
        [Option.some("Lena Hofmann")],
      ]);
    })
  );

  it.effect("says that a page is the same until something on it changes", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { page } = yield* SegmentLists;
      const { inProduction, projectId } = yield* createTesters;
      const question = everythingIn(inProduction, projectId);
      const { digest, version } = yield* askFor(question);

      yield* flags.create({ ...checkout, ...named("search"), projectId });

      const afterFlag = yield* page({ ...question, known: digest });

      assert.strictEqual(afterFlag._tag, "Same");

      assert.notStrictEqual(afterFlag.version, version);

      yield* segments.create({ ...testers, ...named("staff"), projectId });

      const { rows, total } = yield* askFor({ ...question, known: digest });

      assert.deepStrictEqual(
        [Arr.map(rows, ({ key }) => String(key)), total],
        [["staff", "testers"], 2]
      );
    })
  );

  it.effect("finds a segment by its key, with its uses, until it is gone", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { byKey } = yield* SegmentLists;
      const { inProduction, projectId, segment } = yield* createTesters;
      const question = { projectId, key: segment.key };
      const first = yield* byKey(question);
      const known = "digest" in first ? first.digest : "";

      yield* flags.create({ ...checkout, ...named("search"), projectId });

      const same = yield* byKey({ ...question, known });

      yield* flags.saveConfig({
        ...inProduction,
        config: servingSegment("testers"),
        expectedRevision: 0,
      });

      const used = yield* byKey({ ...question, known });

      assert.deepStrictEqual(
        [first._tag, same._tag, used._tag],
        ["Segment", "Same", "Segment"]
      );

      assert.deepStrictEqual(
        "segment" in used
          ? Arr.map(used.segment.environments, ({ environmentId, uses }) => [
              environmentId === inProduction.environmentId,
              uses,
            ])
          : [],
        [
          [true, 1],
          [false, 0],
        ]
      );

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 1,
      });

      yield* segments.delete({ projectId, segmentId: segment.id });

      const last = yield* byKey({ ...question, known });

      assert.strictEqual(last._tag, "NoSegment");
    })
  );

  it.effect("nobody gets a kept answer without access to the project", () =>
    Effect.gen(function* () {
      const { byKey, page } = yield* SegmentLists;
      const { inProduction, projectId, segment } = yield* createTesters;
      const question = everythingIn(inProduction, projectId);
      const { digest } = yield* askFor(question);

      const refused = yield* Effect.all(
        [
          outcomeOf(page({ ...question, known: digest })),
          outcomeOf(byKey({ projectId, key: segment.key })),
        ],
        { concurrency: 1 }
      ).pipe(
        Effect.provideService(Access, { roles: Effect.succeed(new Map()) })
      );

      assert.deepStrictEqual(refused, ["ProjectNotFound", "ProjectNotFound"]);
    })
  );

  it.effect(
    "tells a member which segments and environments a project has",
    () =>
      Effect.gen(function* () {
        const segments = yield* Segments;
        const { existing } = yield* SegmentLists;
        const { inProduction, projectId } = yield* createShop;
        const other = yield* createShop;
        const { environmentId } = inProduction;

        const own = yield* segments.create({ ...testers, projectId });

        const foreign = yield* segments.create({
          ...testers,
          projectId: other.projectId,
        });

        const segmentId = yield* Effect.map(newId, (id) =>
          SegmentIdSchema.make(id)
        );

        const missingEnvironment = yield* Effect.map(newId, (id) =>
          EnvironmentIdSchema.make(id)
        );

        const place = { environmentId, segmentId: own.id };

        const question = {
          places: [
            { ...place, segmentId },
            { ...place, segmentId: foreign.id },
            { ...place, environmentId: missingEnvironment },
            { ...place, environmentId: other.inProduction.environmentId },
            place,
          ],
          projectId,
        };

        const found = yield* existing(question);

        const refused = yield* outcomeOf(existing(question)).pipe(
          Effect.provideService(Access, { roles: Effect.succeed(new Map()) })
        );

        assert.deepStrictEqual(found, [place]);

        assert.strictEqual(refused, "ProjectNotFound");
      })
  );
});
