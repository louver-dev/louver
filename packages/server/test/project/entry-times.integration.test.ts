import { assert, it } from "@effect/vitest";
import {
  ChangedTimesSchema,
  EntryTimesSchema,
} from "@louver/contracts/audit/entry-times";
import { subjectOf } from "@louver/contracts/audit/event";
import { ProjectIdSchema } from "@louver/contracts/id";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { layerFromFile } from "@louver/db/test-node";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { Access } from "@louver/server/access";
import { Audit, databaseAudit, events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { CallerSession } from "@louver/server/caller-session";
import { EntryTimes } from "@louver/server/entry-times";
import { sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import { newId, outcomeOf } from "#test/setup/shop.ts";

const Services = Layer.mergeAll(AuditLog.layer, EntryTimes.layer).pipe(
  Layer.provideMerge(databaseAudit),
  Layer.provideMerge(Overtaking),
  Layer.provideMerge(layerFromFile(":memory:"))
);

const signIn = events["user.signedIn"].make({
  method: "password",
  userId: UserIdSchema.make("mira"),
});

const other = Effect.map(newId, (id) =>
  events["project.created"].make({ projectId: ProjectIdSchema.make(id) })
);

const record = Effect.fnUntraced(function* (kind: "other" | "signIn") {
  const audit = yield* Audit;

  yield* audit.record(kind === "signIn" ? signIn : yield* other);
});

const shown = Effect.gen(function* () {
  const { ofInstallation } = yield* AuditLog;
  const entries = yield* ofInstallation({});

  return Arr.reverse(entries);
});

const deleteAll = Effect.gen(function* () {
  const { deleteSome } = yield* EntryTimes;

  yield* Effect.repeat(deleteSome(2), { while: (deleted) => deleted === 2 });
});

const forever = { others: "forever", signIns: "forever" } as const;

const OldEntrySchema = Schema.Struct({
  kind: Schema.Literals(["other", "signIn"]),
  millisUntilNext: Schema.Literals([
    0,
    1,
    Duration.toMillis("10 days"),
    Duration.toMillis("30 days"),
    Duration.toMillis("90 days"),
    Duration.toMillis("1 day"),
    Duration.toMillis("365 days"),
  ]),
});

it.effect.prop(
  "only entries that are older than their time are deleted",
  {
    entries: Schema.Array(OldEntrySchema).check(Schema.isMaxLength(12)),
    saved: EntryTimesSchema,
    changed: ChangedTimesSchema,
  },
  ({ changed, entries, saved }) =>
    Effect.gen(function* () {
      const entryTimes = yield* EntryTimes;

      yield* entryTimes.set(saved);

      yield* Effect.forEach(
        entries,
        ({ kind, millisUntilNext }) =>
          Effect.andThen(record(kind), TestClock.adjust(millisUntilNext)),
        { concurrency: 1, discard: true }
      );

      const { old } = yield* entryTimes.load(changed);
      const times = { ...saved, ...changed };

      yield* entryTimes.set(changed);

      const before = yield* shown;

      yield* deleteAll;

      const after = yield* shown;
      const now = yield* DateTime.now;

      const kept = Arr.filter(before, ({ createdAt, event }) => {
        const time =
          subjectOf(event) === "signIn" ? times.signIns : times.others;

        return (
          time === "forever" ||
          createdAt >=
            now.pipe(DateTime.subtractDuration(time), DateTime.toDate)
        );
      });

      assert.deepStrictEqual(after, kept);

      assert.strictEqual(old, before.length - after.length);
    }).pipe(Effect.provide(Services, { local: true }))
);

it.effect("sign-ins stay for 90 days and the rest forever at first", () =>
  Effect.gen(function* () {
    const { load } = yield* EntryTimes;

    yield* record("other");

    yield* record("signIn");

    yield* TestClock.adjust("90 days");

    yield* record("signIn");

    yield* TestClock.adjust("1 second");

    yield* deleteAll;

    const { saved } = yield* load({});
    const left = yield* shown;

    assert.deepStrictEqual(saved, { others: "forever", signIns: "90 days" });

    assert.deepStrictEqual(
      Arr.map(left, ({ event }) => event._tag),
      ["project.created", "user.signedIn"]
    );
  }).pipe(Effect.provide(Services))
);

it.effect("a longer time counts at once, also in the middle", () =>
  Effect.gen(function* () {
    const { deleteSome, set } = yield* EntryTimes;
    const { ofInstallation } = yield* AuditLog;

    yield* Effect.repeat(record("signIn"), { times: 4 });

    yield* TestClock.adjust("100 days");

    const first = yield* deleteSome(2);

    yield* set(forever);

    const second = yield* deleteSome(2);
    const left = yield* ofInstallation({ subjects: ["signIn"] });

    assert.deepStrictEqual([first, second, left.length], [2, 0, 3]);
  }).pipe(Effect.provide(Services))
);

it.effect("a longer time counts for a deletion that is about to start", () =>
  Effect.gen(function* () {
    const { deleteSome, set } = yield* EntryTimes;

    yield* record("signIn");

    yield* TestClock.adjust("100 days");

    const [deleted] = yield* overtake({
      before: "transaction",
      first: deleteSome(2),
      second: set(forever),
    });

    assert.strictEqual(deleted, 0);
  }).pipe(Effect.provide(Services))
);

it.effect("an owner who loses the role during the save changes nothing", () =>
  Effect.gen(function* () {
    const { load, set } = yield* EntryTimes;
    const { roles } = yield* Access;
    const now = yield* Effect.flatMap(roles, Ref.make);

    const [outcome] = yield* overtake({
      before: "transaction",
      first: Effect.provideService(outcomeOf(set(forever)), Access, {
        roles: Ref.get(now),
      }),
      second: Ref.set(now, new Map()),
    });

    const { saved } = yield* load({});

    assert.strictEqual(outcome, "Forbidden");

    assert.strictEqual(saved.signIns, "90 days");
  }).pipe(Effect.provide(Services))
);

it.effect("two owners can change one time each at the same moment", () =>
  Effect.gen(function* () {
    const { load, set } = yield* EntryTimes;

    yield* overtake({
      before: "transaction",
      first: set({ others: "365 days" }),
      second: set({ signIns: "forever" }),
    });

    const { saved } = yield* load({});

    assert.deepStrictEqual(saved, { others: "365 days", signIns: "forever" });
  }).pipe(Effect.provide(Services))
);

it.effect("times that Louver cannot read delete nothing", () =>
  Effect.gen(function* () {
    const db = yield* Database;
    const { deleteSome } = yield* EntryTimes;
    const { entryTimes } = db.tables;

    yield* record("signIn");

    yield* TestClock.adjust("100 days");

    yield* db
      .insert(entryTimes)
      .values({ id: "installation", times: sql`'{"signIns":"1 day"}'` });

    const exit = yield* Effect.exit(deleteSome(2));
    const left = yield* shown;

    assert.strictEqual(exit._tag, "Failure");

    assert.lengthOf(left, 1);
  }).pipe(Effect.provide(Services))
);

it.effect("the log goes on after an entry that is deleted by now", () =>
  Effect.gen(function* () {
    const { ofInstallation } = yield* AuditLog;

    yield* record("other");

    yield* record("signIn");

    yield* TestClock.adjust("100 days");

    yield* record("other");

    const [last] = yield* ofInstallation({});

    const [signedIn] = yield* ofInstallation({ subjects: ["signIn"] });

    yield* deleteAll;

    const older = yield* Effect.fromNullishOr(signedIn).pipe(
      Effect.flatMap(({ id }) => ofInstallation({ before: id }))
    );

    const left = yield* shown;

    assert.lengthOf(older, 1);

    assert.deepStrictEqual(left, [...older, last]);
  }).pipe(Effect.provide(Services))
);

it.effect("only an owner sees and changes the times, and the log says so", () =>
  Effect.gen(function* () {
    const { load, set } = yield* EntryTimes;
    const { ofInstallation } = yield* AuditLog;

    const outcomes = yield* Effect.forEach(
      [load({}), set(forever)],
      (call) => outcomeOf<unknown, { readonly _tag: string }, never>(call),
      { concurrency: 1 }
    ).pipe(Effect.provideService(Access, { roles: Effect.succeed(new Map()) }));

    const signedOut = yield* Effect.provideService(
      outcomeOf(set(forever)),
      CallerSession,
      new Unauthorized()
    );

    yield* set(forever);

    yield* set(forever);

    const entries = yield* ofInstallation({ subjects: ["auditLog"] });

    assert.deepStrictEqual(
      [...outcomes, signedOut],
      Arr.replicate("Forbidden", 3)
    );

    assert.deepStrictEqual(
      Arr.map(entries, ({ event }) => event),
      [events["auditLog.timesSet"].make(forever)]
    );
  }).pipe(Effect.provide(Services))
);
