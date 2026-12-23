import { assert } from "@effect/vitest";
import { onEachDatabase } from "@louver/server/test-databases";
import { isDefect } from "@louver/server/test-shop";
import type { DBAdapter, DBTransactionAdapter } from "better-auth/adapters";
import { memoryAdapter } from "better-auth/adapters/memory";
import { Effect } from "effect";

import { makeBetterAuthDatabase } from "#auth/adapter/adapter.ts";
import { AuthTables } from "#auth/auth-tables.ts";

import {
  LimitsCaseSchema,
  UsersCaseSchema,
  changeLimits,
  findUsers,
  options,
} from "./setup/steps.ts";

const agreeOn = Effect.fnUntraced(function* <A>(
  run: (adapter: DBAdapter) => Effect.Effect<A>
) {
  const database = yield* makeBetterAuthDatabase;
  const reference = memoryAdapter({ rateLimit: [], user: [] });

  assert.deepStrictEqual(
    yield* run(database(options)),
    yield* run(reference(options))
  );
}, Effect.scoped);

const newLimit = {
  data: { count: 1, key: "new", lastRequest: 1 },
  model: "rateLimit",
};

const createTwice = (adapter: DBTransactionAdapter) =>
  adapter.create(newLimit).then(() => adapter.create(newLimit));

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

  it.effect("a transaction that fails leaves nothing", () =>
    Effect.gen(function* () {
      const adapter = (yield* makeBetterAuthDatabase)(options);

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
