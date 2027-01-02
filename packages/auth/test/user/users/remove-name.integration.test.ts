import { assert } from "@effect/vitest";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { columnsWith } from "@louver/db/test-find-text";
import { onSqlite } from "@louver/server/test-databases";
import {
  checkout,
  named,
  newId,
  outcomeOf,
  serving,
  testers,
  withMembers,
} from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { connectUser } from "#test/setup/connected-user.ts";
import { Owner, invite, join, newUser } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";
import { turnOn } from "#test/setup/two-factor.ts";

type Joined = Effect.Success<ReturnType<typeof join>>;

const workIn = Effect.fnUntraced(function* ({ rpc, user }: Joined) {
  const { rpc: askOwner } = yield* Owner;
  const key = yield* newId;
  const { id: projectId } = yield* askOwner("projects.create", named(key));

  yield* askOwner("members.add", {
    projectId,
    role: "admin",
    userId: user.id,
  });

  const { id: environmentId } = yield* rpc("environments.create", {
    ...named("production"),
    projectId,
  });

  const { id: flagId } = yield* rpc("flags.create", {
    ...checkout,
    maintainerId: user.id,
    projectId,
  });

  const { id: segmentId } = yield* rpc("segments.create", {
    ...testers,
    projectId,
  });

  yield* rpc("flags.saveConfig", {
    environmentId,
    flagId,
    projectId,
    config: serving("on"),
    expectedRevision: 0,
  });

  yield* rpc("segments.saveConfig", {
    environmentId,
    projectId,
    segmentId,
    config: withMembers("ada"),
    expectedRevision: 0,
  });
});

const busyUser = Effect.gen(function* () {
  const { createLink } = yield* Owner;
  const person = yield* connectUser();
  const { name } = yield* newUser;

  yield* person.rpc("accessTokens.create", {
    expiresAt: Option.none(),
    limits: { projects: "all", readOnly: false },
    name: named("deploy").name,
  });

  yield* workIn(person);

  yield* person.rpc("users.rename", { name });

  yield* turnOn(person);

  yield* createLink(person.user.id);

  return { ...person.user, name, oldName: person.user.name };
});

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
