import { assert } from "@effect/vitest";
import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "@louver/contracts/id";
import { NameSchema } from "@louver/contracts/text";
import { Access } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
import { UserNames } from "@louver/server/audit";
import { FlagLists } from "@louver/server/flag-lists";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";

import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  editFlag,
  named,
  newId,
  newUser,
  outcomeOf,
  serving,
  testers,
} from "#test/setup/shop.ts";
import { spyOnDatabase } from "#test/setup/spied-database.ts";

const everythingIn = ({
  environmentId,
  projectId,
}: Effect.Success<typeof createShop>["inProduction"]) =>
  ({
    environmentId,
    projectId,
    group: "auto",
    language: "en",
    maintainer: [],
    query: "",
    rows: 50,
    sort: ["", "auto"],
    state: [],
    tag: [],
  }) as const;

const placeOf = ({
  environmentId,
  flagId,
}: Effect.Success<typeof createShop>["inProduction"]) => ({
  environmentId,
  flagId,
});

const askFor = Effect.fnUntraced(function* (
  question: Parameters<FlagLists["Service"]["page"]>[0]
) {
  const { page } = yield* FlagLists;

  const answer = yield* page(question);

  return yield* Predicate.isTagged(answer, "Page")
    ? Effect.succeed(answer)
    : Effect.die("The page is still the same");
});

const namesFrom = (name: Ref.Ref<string>) =>
  FlagLists.layer.pipe(
    Layer.provide(
      Layer.succeed(UserNames, (ids) =>
        name.pipe(
          Ref.get,
          Effect.map((current) => new Map(Arr.map(ids, (id) => [id, current])))
        )
      )
    )
  );

const WithLists = FlagLists.layer.pipe(Layer.provideMerge(Services));

onEachDatabase(WithLists, (it) => {
  it.effect("a page is never older than the last change", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction, projectId } = yield* createShop;
      const question = everythingIn(inProduction);
      const before = yield* askFor(question);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 0,
      });

      yield* flags.create({ ...checkout, ...named("search"), projectId });

      const after = yield* askFor(question);

      assert.deepStrictEqual(
        [before.states, after.states],
        [
          { new: 1, off: 0, on: 0, partial: 0 },
          { new: 1, off: 0, on: 1, partial: 0 },
        ]
      );

      yield* flags.delete({ flagId: flag.id, projectId });

      const last = yield* askFor(question);

      assert.deepStrictEqual(
        Arr.map(last.rows, ({ key }) => String(key)),
        ["search"]
      );
    })
  );

  it.effect("says that a page is the same until something on it changes", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { page } = yield* FlagLists;
      const { flag, inProduction, projectId } = yield* createShop;
      const question = everythingIn(inProduction);
      const { digest, version } = yield* askFor(question);

      yield* segments.create({ ...testers, projectId });

      const afterSegment = yield* page({ ...question, known: digest });

      assert.strictEqual(afterSegment._tag, "Same");

      assert.notStrictEqual(afterSegment.version, version);

      yield* editFlag(
        { flagId: flag.id, projectId },
        { name: NameSchema.make("Kasse") }
      );

      const afterRename = yield* askFor({ ...question, known: digest });

      assert.deepStrictEqual(
        Arr.map(afterRename.rows, ({ name }) => String(name)),
        ["Kasse"]
      );
    })
  );
});

onSqlite(WithLists, (it) => {
  it.effect("nobody gets a kept answer without access to the project", () =>
    Effect.gen(function* () {
      const { existing, hits, options, page } = yield* FlagLists;
      const { inProduction, projectId } = yield* createShop;
      const question = everythingIn(inProduction);
      const { digest } = yield* askFor(question);

      const refused = yield* Effect.all(
        [
          outcomeOf(page(question)),
          outcomeOf(page({ ...question, known: digest })),
          outcomeOf(options({ ...question, filter: "tag", text: "" })),
          outcomeOf(hits({ ...question, opened: [] })),
          outcomeOf(existing({ places: [placeOf(inProduction)], projectId })),
        ],
        { concurrency: 1 }
      ).pipe(
        Effect.provideService(Access, { roles: Effect.succeed(new Map()) })
      );

      assert.deepStrictEqual(
        refused,
        Arr.replicate("ProjectNotFound", refused.length)
      );
    })
  );

  it.effect("a project that does not exist has no page", () =>
    Effect.gen(function* () {
      const { page } = yield* FlagLists;
      const { inProduction } = yield* createShop;

      const projectId = yield* Effect.map(newId, (id) =>
        ProjectIdSchema.make(id)
      );

      const outcome = yield* outcomeOf(
        page({ ...everythingIn(inProduction), projectId })
      );

      assert.strictEqual(outcome, "ProjectNotFound");
    })
  );

  it.effect("while nothing changes, a page does not read the flags again", () =>
    Effect.gen(function* () {
      const { inProduction } = yield* createShop;
      const question = everythingIn(inProduction);
      const { provideTo, queries, snapshots } = yield* spyOnDatabase;

      yield* Effect.gen(function* () {
        yield* askFor(question);

        queries.mockClear();

        yield* askFor({ ...question, query: "checkout" });
      }).pipe(provideTo(FlagLists.layer));

      assert.deepStrictEqual(
        [snapshots.mock.calls.length, queries.mock.calls.length],
        [1, 1]
      );
    })
  );

  it.effect("while nothing changes, a page is not put together again", () =>
    Effect.gen(function* () {
      const { inProduction } = yield* createShop;
      const question = everythingIn(inProduction);
      const first = yield* askFor(question);
      const second = yield* askFor({ ...question, known: "older" });

      assert.strictEqual(second.rows, first.rows);
    })
  );

  it.effect("a hundred pages at once share what they read", () =>
    Effect.gen(function* () {
      const { flag, inProduction, projectId } = yield* createShop;
      const question = everythingIn(inProduction);
      const { provideTo, queries, snapshots } = yield* spyOnDatabase;

      yield* Effect.gen(function* () {
        yield* askFor(question);

        yield* editFlag({ flagId: flag.id, projectId }, { tags: ["new"] });

        queries.mockClear();

        snapshots.mockClear();

        yield* Effect.replicateEffect(askFor(question), 100, {
          concurrency: "unbounded",
          discard: true,
        });
      }).pipe(provideTo(FlagLists.layer));

      assert.strictEqual(snapshots.mock.calls.length, 1);

      assert.isBelow(queries.mock.calls.length, 10);
    })
  );

  it.effect("needs no names to say which flags exist", () =>
    Effect.gen(function* () {
      const { inProduction, projectId } = yield* createShop;
      const missing = yield* newId;

      const nobodyAsks = FlagLists.layer.pipe(
        Layer.provide(
          Layer.succeed(UserNames, () => Effect.die("Nobody needs a name"))
        )
      );

      const existing = yield* Effect.flatMap(FlagLists, (lists) =>
        lists.existing({
          places: [
            placeOf(inProduction),
            { ...placeOf(inProduction), flagId: FlagIdSchema.make(missing) },
            {
              ...placeOf(inProduction),
              environmentId: EnvironmentIdSchema.make(missing),
            },
          ],
          projectId,
        })
      ).pipe(Effect.provide(nobodyAsks, { local: true }));

      assert.deepStrictEqual(existing, [placeOf(inProduction)]);
    })
  );

  it.effect("a page has the names that people have now", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const question = everythingIn(inProduction);
      const userId = yield* newUser;
      const name = yield* Ref.make("Lena");

      yield* flags
        .saveConfig({
          ...inProduction,
          config: serving("on"),
          expectedRevision: 0,
        })
        .pipe(Effect.provideService(Actor, userId));

      const names = yield* Effect.gen(function* () {
        const first = yield* askFor(question);

        yield* Ref.set(name, "Lena Hofmann");

        const second = yield* askFor({ ...question, known: first.digest });

        return Arr.map([first, second], ({ rows }) =>
          Arr.map(rows, Struct.get("changedBy"))
        );
      }).pipe(Effect.provide(namesFrom(name), { local: true }));

      assert.deepStrictEqual(names, [
        [Option.some("Lena")],
        [Option.some("Lena Hofmann")],
      ]);
    })
  );

  it.effect("finds the hits, the options and the flags that exist", () =>
    Effect.gen(function* () {
      const { existing, hits, options } = yield* FlagLists;
      const { inProduction, projectId } = yield* createShop;
      const question = everythingIn(inProduction);

      const deletedId = yield* Effect.map(newId, (id) => FlagIdSchema.make(id));

      const offered = yield* hits({ ...question, opened: [], query: "check" });

      const tags = yield* options({
        ...question,
        filter: "tag",
        text: "check",
      });

      const place = placeOf(inProduction);

      const exists = yield* existing({
        places: [place, { ...place, flagId: deletedId }],
        projectId,
      });

      assert.deepStrictEqual(
        [offered.total, tags.options, exists],
        [1, [{ count: 1, label: "checkout", value: "checkout" }], [place]]
      );
    })
  );
});
