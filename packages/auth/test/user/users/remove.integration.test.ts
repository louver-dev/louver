import { assert } from "@effect/vitest";
import type { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";

import { AuthTables } from "#auth/auth-tables.ts";
import { Owner, invite } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const Services = Layer.merge(InstallationWithOwner, AuthTables.layer).pipe(
  Layer.provideMerge(Overtaking)
);

const badRequest = HttpStatus.fromLiteral("BadRequest");
const ok = HttpStatus.fromLiteral("Ok");

const inviteAndRemove = Effect.gen(function* () {
  const { rpc: askOwner } = yield* Owner;
  const { link, setPassword, user } = yield* invite();

  return {
    remove: outcomeOf(askOwner("users.remove", { userId: user.id })),
    useLink: setPassword(link),
    userId: user.id,
  };
});

const leftOf = Effect.fnUntraced(function* (userId: typeof UserIdSchema.Type) {
  const db = yield* Database;
  const { accounts, verifications } = yield* AuthTables;

  return yield* Effect.all(
    [
      db.$count(accounts, eq(accounts.userId, userId)),
      db.$count(verifications, eq(verifications.value, userId)),
    ],
    { concurrency: 1 }
  );
});

onSqlite(Services, (it) => {
  it.effect(
    "nothing is left of a user who is removed during the use of their link",
    () =>
      Effect.gen(function* () {
        const { remove, useLink, userId } = yield* inviteAndRemove;

        const outcomes = yield* overtake({
          before: "transaction",
          first: useLink,
          second: remove,
        });

        const left = yield* leftOf(userId);

        assert.deepStrictEqual(outcomes, [badRequest, "Success"]);

        assert.deepStrictEqual(left, [0, 0]);
      })
  );

  it.effect(
    "nothing is left of a user who uses their link during the removal",
    () =>
      Effect.gen(function* () {
        const { remove, useLink, userId } = yield* inviteAndRemove;

        const outcomes = yield* overtake({
          before: "transaction",
          first: remove,
          second: useLink,
        });

        const left = yield* leftOf(userId);

        assert.deepStrictEqual(outcomes, ["Success", ok]);

        assert.deepStrictEqual(left, [0, 0]);
      })
  );
});
