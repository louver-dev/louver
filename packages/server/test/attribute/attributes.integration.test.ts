import { assert } from "@effect/vitest";
import type { ProjectId } from "@louver/contracts/id";
import { ProjectNewsSchema } from "@louver/contracts/project/live";
import { Database } from "@louver/db/database";
import { Attributes } from "@louver/server/attributes";
import { Rulesets } from "@louver/server/rulesets";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { LiveVersions } from "#server/watch/live-versions.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  outcomeOf,
  serveFirst,
} from "#test/setup/shop.ts";

const WithAttributes = Layer.mergeAll(
  Attributes.layer,
  LiveVersions.layer
).pipe(Layer.provideMerge(Services));

const SimilarContextsSchema = Schema.Record(
  Schema.Literals(["team", "user"]),
  Schema.Record(
    Schema.Literals(["constructor", "plan"]),
    Schema.Union([
      Schema.Literals(["boolean", "number", "text"]),
      Schema.Array(Schema.Literals(["", "free", "pro"])).check(
        Schema.isMaxLength(4)
      ),
    ])
  )
);

const rowsIn = Effect.fnUntraced(function* (projectId: ProjectId) {
  const db = yield* Database;
  const { attributes } = db.tables;

  return yield* db
    .select()
    .from(attributes)
    .where(eq(attributes.projectId, projectId));
});

const storedIn = (projectId: ProjectId) =>
  Effect.map(rowsIn(projectId), (rows) =>
    Arr.map(rows, ({ attribute, kind, type, value }) =>
      Arr.join([kind, attribute, type, value], " ")
    )
  );

const followPage = Effect.fnUntraced(function* (projectId: ProjectId) {
  const { follow } = yield* LiveVersions;

  const news = yield* follow({ projectId }).pipe(
    Stream.filter(ProjectNewsSchema.guards.ProjectChanged),
    Stream.toQueue({ capacity: "unbounded" })
  );

  yield* Queue.take(news);

  return { next: Queue.take(news).pipe(Effect.timeout("10 seconds")) };
});

onSqlite(WithAttributes, (it) => {
  it.effect("the apps of a project add up, also with two types", () =>
    Effect.gen(function* () {
      const { describe } = yield* Attributes;
      const { inProduction, inStaging, projectId } = yield* createShop;
      const other = yield* createShop;

      yield* describe(inProduction.environmentId, {
        team: { size: "number" },
        user: { plan: ["free", "pro"] },
      });

      yield* describe(inStaging.environmentId, {
        team: { size: "text" },
        user: { plan: ["pro", "max"] },
      });

      const stored = yield* storedIn(projectId);
      const storedInOther = yield* storedIn(other.projectId);

      assert.sameMembers(stored, [
        "team size number ",
        "team size text ",
        "user plan value free",
        "user plan value max",
        "user plan value pro",
      ]);

      assert.deepStrictEqual(storedInOther, []);
    })
  );

  it.effect.prop(
    "the order and repeated descriptions make no difference",
    [SimilarContextsSchema, SimilarContextsSchema],
    ([one, two]) =>
      Effect.gen(function* () {
        const { describe } = yield* Attributes;
        const first = yield* createShop;
        const second = yield* createShop;

        yield* Effect.forEach(
          [one, two],
          (contexts) => describe(first.inProduction.environmentId, contexts),
          { concurrency: 1 }
        );

        yield* Effect.forEach(
          [two, one, one, two],
          (contexts) => describe(second.inProduction.environmentId, contexts),
          { concurrency: 1 }
        );

        const inOrder = yield* storedIn(first.projectId);
        const mixed = yield* storedIn(second.projectId);

        assert.sameMembers(inOrder, mixed);
      }),
    { arbitrary: { runs: 30 } }
  );

  it.effect("open pages load the project again, but no app its flags", () =>
    Effect.gen(function* () {
      const { deleteOld, describe } = yield* Attributes;
      const { changes } = yield* Rulesets;
      const { inProduction, projectId } = yield* createShop;

      const flags = yield* changes(inProduction.environmentId).pipe(
        Stream.toQueue({ capacity: "unbounded" })
      );

      yield* Queue.take(flags);

      const firstPage = yield* followPage(projectId);

      yield* describe(inProduction.environmentId, {
        user: { seats: "number" },
      });

      const added = yield* firstPage.next;

      yield* TestClock.adjust("31 days");

      const secondPage = yield* followPage(projectId);

      yield* deleteOld;

      const deleted = yield* secondPage.next;

      yield* serveFirst(inProduction, "beta");

      const next = yield* Queue.take(flags);

      assert.notStrictEqual(added.version, deleted.version);

      assert.isTrue(next.flags["checkout"]?.on);
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer()))
  );

  it.effect("writes the time of a known attribute only once a day", () =>
    Effect.gen(function* () {
      const { describe } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;

      const hoursAfter = Effect.fnUntraced(function* (
        pause: "1 hour" | "23 hours"
      ) {
        yield* TestClock.adjust(pause);

        yield* describe(inProduction.environmentId, {
          user: { seats: "number" },
        });

        const rows = yield* rowsIn(projectId);

        return Arr.map(
          rows,
          ({ lastSentAt }) => lastSentAt.getTime() / 3_600_000
        );
      });

      const times = yield* Effect.forEach(
        ["1 hour", "23 hours", "1 hour"] as const,
        (pause) => hoursAfter(pause),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(times, [[1], [1], [25]]);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("deletes only what no app described for 30 days", () =>
    Effect.gen(function* () {
      const { deleteOld, describe } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;
      const other = yield* createShop;

      yield* describe(inProduction.environmentId, {
        user: { plan: ["free", "pro"] },
      });

      yield* TestClock.adjust("1 day");

      yield* describe(inProduction.environmentId, { user: { plan: ["pro"] } });

      yield* describe(other.inProduction.environmentId, {
        user: { plan: ["free"] },
      });

      yield* TestClock.adjust("30 days");

      yield* deleteOld;

      const left = yield* storedIn(projectId);
      const leftInOther = yield* storedIn(other.projectId);

      assert.deepStrictEqual(
        [left, leftInOther],
        [["user plan value pro"], ["user plan value free"]]
      );
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("keeps a value that an app described 29 days ago with others", () =>
    Effect.gen(function* () {
      const { deleteOld, describe } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;

      const sendAfter = Effect.fnUntraced(function* (
        pause: "0 hours" | "23 hours",
        plan: readonly string[]
      ) {
        yield* TestClock.adjust(pause);

        yield* describe(inProduction.environmentId, { user: { plan } });
      });

      yield* sendAfter("0 hours", ["free"]);

      yield* sendAfter("23 hours", ["free", "pro"]);

      yield* sendAfter("23 hours", ["free", "pro"]);

      yield* TestClock.adjust("29 days");

      yield* deleteOld;

      const left = yield* storedIn(projectId);

      assert.sameMembers(left, ["user plan value free", "user plan value pro"]);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect.each([
    { more: ["3", "4"], name: "a full project" },
    { more: Arr.makeBy(2001, String), name: "a description that is too large" },
  ])("$name stores nothing new, but what is there stays", ({ more }) =>
    Effect.gen(function* () {
      const { describe } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;
      const plan = Arr.makeBy(1999, String);

      yield* describe(inProduction.environmentId, { user: { plan } });

      yield* TestClock.adjust("1 day");

      const outcome = yield* describe(inProduction.environmentId, {
        user: { plan: ["0"], seats: more },
      }).pipe(outcomeOf);

      const rows = yield* rowsIn(projectId);

      const today = yield* DateTime.nowAsDate;

      const sentToday = Arr.filter(
        rows,
        ({ lastSentAt }) => lastSentAt.getTime() === today.getTime()
      );

      assert.strictEqual(outcome, "TooManyAttributes");

      assert.lengthOf(rows, plan.length);

      assert.deepStrictEqual(
        Arr.map(sentToday, ({ value }) => value),
        ["0"]
      );
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
