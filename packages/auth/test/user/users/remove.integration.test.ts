import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "#auth/auth-tables.ts";
import { Owner, invite } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const Services = Layer.merge(InstallationWithOwner, AuthTables.layer);

onEachDatabase(Services, (it) => {
  it.effect.each([
    { link: "0 millis", removal: "300 millis", when: "after" },
    { link: "300 millis", removal: "0 millis", when: "before" },
  ] as const)(
    "an owner removes a user just $when they use their link",
    (delays) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { accounts, users, verifications } = yield* AuthTables;
        const { rpc: askOwner } = yield* Owner;
        const { link, setPassword, user } = yield* invite();
        const { id: userId } = user;

        const holdUser = db.transaction(
          Effect.gen(function* () {
            yield* db
              .update(users)
              .set({ owner: sql`${users.owner}` })
              .where(eq(users.id, userId));

            yield* Effect.sleep("600 millis");
          })
        );

        const { removed } = yield* Effect.all(
          {
            held: holdUser,
            link: Effect.delay(setPassword(link), delays.link),
            removed: askOwner("users.remove", { userId }).pipe(
              outcomeOf,
              Effect.delay(delays.removal)
            ),
          },
          { concurrency: "unbounded" }
        );

        const left = yield* Effect.all(
          [
            db.$count(accounts, eq(accounts.userId, userId)),
            db.$count(verifications, eq(verifications.value, userId)),
          ],
          { concurrency: 1 }
        );

        assert.strictEqual(removed, "Success");

        assert.deepStrictEqual(left, [0, 0]);
      })
  );
});
