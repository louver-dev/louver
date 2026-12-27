import { assert } from "@effect/vitest";
import { onEachDatabase } from "@louver/server/test-databases";
import { isDefect } from "@louver/server/test-shop";
import type { DBAdapter, DBTransactionAdapter } from "better-auth/adapters";
import { memoryAdapter } from "better-auth/adapters/memory";
import * as Effect from "effect/Effect";

import { AuthTables } from "../../src/auth-tables.ts";
import { betterAuthDatabase } from "../../src/session/adapter.ts";
import {
  LimitsCaseSchema,
  UsersCaseSchema,
  changeLimits,
  findUsers,
  options,
} from "../setup/adapter-steps.ts";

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

const createTwice = (adapter: DBTransactionAdapter) =>
  Array.fromAsync([newLimit, newLimit], (limit) => adapter.create(limit));

onEachDatabase(AuthTables.layer, (it) => {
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
