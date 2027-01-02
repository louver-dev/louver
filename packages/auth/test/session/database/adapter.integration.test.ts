import { assert } from "@effect/vitest";
import { onSqlite } from "@louver/server/test-databases";
import { isDefect } from "@louver/server/test-shop";
import { shortTurns } from "@louver/server/test-trace";
import type {
  DBAdapter,
  DBTransactionAdapter,
  Where,
} from "better-auth/adapters";
import { memoryAdapter } from "better-auth/adapters/memory";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";

import { AuthTables } from "#auth/auth-tables.ts";
import { betterAuthDatabase } from "#auth/session/database/adapter.ts";
import {
  LimitsCaseSchema,
  UsersCaseSchema,
  changeLimits,
  findUsers,
  options,
} from "#test/setup/adapter-steps.ts";

const agreeOn = Effect.fnUntraced(function* <A>(
  run: (adapter: DBAdapter) => Effect.Effect<A>
) {
  const database = yield* betterAuthDatabase;
  const reference = memoryAdapter({ rateLimit: [], user: [] });

  const fromDatabase = yield* run(database(options));
  const fromReference = yield* run(reference(options));

  assert.deepStrictEqual(fromDatabase, fromReference);
}, Effect.scoped);

const newLimit = {
  data: { count: 1, key: "new", lastRequest: 1 },
  model: "rateLimit",
};

const atTheSameTime = Effect.fnUntraced(function* <A>(
  key: string,
  request: (
    adapter: DBAdapter,
    row: { readonly model: string; readonly where: Where[] }
  ) => Promise<A>
) {
  const adapter = (yield* betterAuthDatabase)(options);
  const model = "rateLimit";
  const where = [{ field: "key", value: key }];
  const run = Effect.promise(() => request(adapter, { model, where }));

  yield* Effect.promise(() =>
    adapter.create({ data: { key, count: 1, lastRequest: 1 }, model })
  );

  return yield* Effect.all([run, run], { concurrency: 2 });
}, Effect.scoped);

const createTwice = (adapter: DBTransactionAdapter) =>
  Array.fromAsync([newLimit, newLimit], (limit) => adapter.create(limit));

onSqlite(AuthTables.layer, (it) => {
  it.effect.prop(
    "changes the same rows as the reference adapter of Better Auth",
    { limits: LimitsCaseSchema },
    ({ limits }) => agreeOn((adapter) => changeLimits(adapter, limits)),
    60_000
  );

  it.effect.prop(
    "finds the same rows by date, by switch and by what is missing",
    { users: UsersCaseSchema },
    ({ users }) => agreeOn((adapter) => findUsers(adapter, users)),
    60_000
  );

  it.effect("changes one row, even if more match", () =>
    Effect.gen(function* () {
      const adapter = (yield* betterAuthDatabase)(options);
      const model = "rateLimit";

      const countOf = (lastRequest: number) => ({
        model,
        where: [{ field: "lastRequest", value: lastRequest }],
      });

      const count = (lastRequest: number) =>
        Effect.promise(() => adapter.count(countOf(lastRequest)));

      yield* Effect.forEach(
        ["first", "second", "third"],
        (key) =>
          Effect.promise(() =>
            adapter.create({ data: { key, count: 1, lastRequest: 7 }, model })
          ),
        { concurrency: 1 }
      );

      yield* Effect.promise(() => adapter.consumeOne(countOf(7)));

      const afterConsuming = yield* count(7);

      assert.strictEqual(afterConsuming, 2);

      yield* Effect.promise(() =>
        adapter.incrementOne({ ...countOf(7), increment: { lastRequest: 1 } })
      );

      const unchanged = yield* count(7);
      const incremented = yield* count(8);

      assert.strictEqual(unchanged, 1);

      assert.strictEqual(incremented, 1);
    }).pipe(Effect.scoped)
  );

  it.effect("a transaction that fails leaves nothing", () =>
    Effect.gen(function* () {
      const adapter = (yield* betterAuthDatabase)(options);

      const failed = yield* isDefect(
        Effect.promise(() => adapter.transaction(createTwice))
      );

      const left = yield* Effect.promise(() =>
        adapter.count({
          model: "rateLimit",
          where: [{ field: "key", value: "new" }],
        })
      );

      assert.isTrue(failed);

      assert.strictEqual(left, 0);
    }).pipe(Effect.scoped)
  );
});

onSqlite(AuthTables.layer.pipe(Layer.provideMerge(shortTurns)), (it) => {
  it.effect("only one of two requests at the same time uses up a row", () =>
    Effect.gen(function* () {
      const used = yield* atTheSameTime("once", (adapter, row) =>
        adapter.consumeOne(row)
      );

      assert.strictEqual(Arr.countBy(used, Predicate.isNotNull), 1);
    })
  );

  it.effect("two requests at the same time both count", () =>
    Effect.gen(function* () {
      const counted = yield* atTheSameTime("counted", (adapter, row) =>
        adapter.incrementOne<{ count: number }>({
          ...row,
          increment: { count: 1 },
        })
      );

      assert.sameMembers(
        Arr.map(counted, (row) => row?.count),
        [2, 3]
      );
    })
  );

  it.effect("two requests at the same time do not pass a limit", () =>
    Effect.gen(function* () {
      const counted = yield* atTheSameTime("limited", (adapter, row) =>
        adapter.incrementOne({
          ...row,
          increment: { count: 1 },
          where: [...row.where, { field: "count", operator: "lt", value: 2 }],
        })
      );

      assert.strictEqual(Arr.countBy(counted, Predicate.isNotNull), 1);
    })
  );
});
