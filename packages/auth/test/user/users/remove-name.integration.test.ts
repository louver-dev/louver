import { assert } from "@effect/vitest";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { columnsWith } from "@louver/db/test-find-text";
import { onSqlite } from "@louver/server/test-databases";
import { named, outcomeOf } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { Owner, invite, join, newUser } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";
import { busyUser } from "#test/setup/user/busy-user.ts";

const placesOf = ({ email, name, oldName }: Effect.Success<typeof busyUser>) =>
  Effect.forEach([email, name, oldName], (text) => columnsWith(text), {
    concurrency: 1,
  });

const entriesAbout = Effect.fnUntraced(function* (userId: string) {
  const db = yield* Database;

  const rows = yield* db
    .select()
    .from(db.tables.auditEvents)
    .orderBy(db.tables.auditEvents.id);

  return Arr.flatMap(rows, ({ actorId, actorName, event }) =>
    Arr.contains([actorId, event["userId"]], userId)
      ? [
          {
            actorId,
            actorName,
            tag: event["_tag"],
            userName: event["userName"],
          },
        ]
      : []
  );
});

const removals = {
  "with the removal": (userId: UserId) =>
    Effect.flatMap(Owner, ({ rpc }) => rpc("users.removeWithName", { userId })),
  later: (userId: UserId) =>
    Effect.flatMap(Owner, ({ rpc }) =>
      Effect.andThen(
        rpc("users.remove", { userId }),
        rpc("users.removeName", { userId })
      )
    ),
};

onSqlite(InstallationWithOwner, (it) => {
  it.effect.each(["with the removal", "later"] as const)(
    "no name and no email is left if an owner takes the name out $0",
    (moment) =>
      Effect.gen(function* () {
        const { user: owner } = yield* Owner;
        const person = yield* busyUser;
        const { id: userId } = person;
        const before = yield* placesOf(person);
        const entries = yield* entriesAbout(userId);

        yield* removals[moment](userId);

        const after = yield* placesOf(person);
        const left = yield* entriesAbout(userId);

        const inLog = ["louver_audit_log.actor_name", "louver_audit_log.event"];

        assert.deepStrictEqual(before, [
          ["louver_users.email"],
          [...inLog, "louver_users.name"],
          inLog,
        ]);

        assert.deepStrictEqual(after, [[], [], []]);

        assert.deepStrictEqual(
          Arr.map(left, ({ actorName, tag }) => [tag, actorName]),
          [
            ...Arr.map(entries, ({ actorId, tag }) => [
              tag,
              actorId === owner.id ? owner.name : null,
            ]),
            ["user.removed", owner.name],
            ["user.nameRemoved", owner.name],
          ]
        );
      })
  );

  it.effect("only the name of this user goes, and only once", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;

      const inviteAda = Effect.flatMap(newUser, ({ email }) =>
        askOwner("users.create", {
          email,
          language: "en",
          name: named("Ada").name,
          owner: false,
        })
      );

      const { user } = yield* inviteAda;
      const { user: namesake } = yield* inviteAda;

      yield* askOwner("users.remove", { userId: user.id });

      yield* askOwner("users.removeWithName", { userId: user.id });

      const once = yield* entriesAbout(user.id);

      yield* askOwner("users.removeName", { userId: user.id });

      const twice = yield* entriesAbout(user.id);
      const [created] = yield* entriesAbout(namesake.id);

      assert.deepStrictEqual(
        Arr.map(twice, ({ tag }) => tag),
        ["user.created", "user.removed", "user.nameRemoved"]
      );

      assert.deepStrictEqual(twice, once);

      assert.strictEqual(created?.userName, namesake.name);
    })
  );

  it.effect("an owner takes out their own name with their account", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* join("owner");

      yield* rpc("users.removeWithName", { userId: user.id });

      const places = yield* columnsWith(user.name);

      assert.deepStrictEqual(places, []);
    })
  );

  it.effect("the name stays while the user exists, and for no owner", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc } = yield* join();
      const { user } = yield* invite();
      const { user: removed } = yield* invite();

      yield* askOwner("users.remove", { userId: removed.id });

      const outcomes = yield* Effect.all(
        [
          outcomeOf(askOwner("users.removeName", { userId: user.id })),
          outcomeOf(rpc("users.removeName", { userId: removed.id })),
        ],
        { concurrency: 1 }
      );

      const places = yield* Effect.forEach(
        [user.name, removed.name],
        (name) => columnsWith(name),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, ["UserStillExists", "Forbidden"]);

      assert.deepStrictEqual(places, [
        ["louver_audit_log.event", "louver_users.name"],
        ["louver_audit_log.event"],
      ]);
    })
  );
});
