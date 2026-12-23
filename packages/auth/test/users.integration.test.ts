import { assert, expect } from "@effect/vitest";
import { Users } from "@louver/auth/users";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import type { UserSchema } from "@louver/contracts/user";
import { EmailSchema, UserIdSchema } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import {
  holdTransactionsOpen,
  recordSteps,
  step,
} from "@louver/server/test-trace";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";

import {
  Owner,
  invite,
  join,
  newUser,
  openBrowser,
  password,
} from "./setup/installation.ts";
import {
  Installation,
  InstallationWithOwner,
  SlowInstallation,
} from "./setup/node.ts";

const shop = { key: EntityKeySchema.make("shop") };

onEachDatabase(Installation, (it) => {
  it.effect("only one of two visitors can set up an installation", () =>
    Effect.gen(function* () {
      const { rpc } = yield* openBrowser();
      assert.isFalse(yield* rpc("setup.isDone", undefined));

      const outcomes = yield* Effect.replicateEffect(
        Effect.flatMap(newUser, (user) =>
          outcomeOf(rpc("setup.run", { ...user, password }))
        ),
        2,
        { concurrency: "unbounded" }
      );

      assert.sameMembers(outcomes, ["AlreadySetUp", "Success"]);
      assert.isTrue(yield* rpc("setup.isDone", undefined));
      assert.strictEqual(
        yield* outcomeOf(rpc("setup.run", { ...(yield* newUser), password })),
        "AlreadySetUp"
      );
    })
  );
});

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("a user without a role sees no project, a member sees one", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* join();

      const input = {
        ...shop,
        name: (yield* newUser).name,
      };

      const project = yield* askOwner("projects.create", input);
      const { id: projectId } = project;

      assert.deepStrictEqual(yield* rpc("projects.list", undefined), []);
      assert.strictEqual(
        yield* outcomeOf(rpc("projects.create", input)),
        "Forbidden"
      );

      yield* askOwner("members.set", {
        projectId,
        role: "viewer",
        userId: user.id,
      });

      assert.deepStrictEqual(yield* rpc("projects.list", undefined), [project]);
      assert.strictEqual(
        yield* outcomeOf(rpc("projects.delete", { projectId })),
        "Forbidden"
      );

      yield* askOwner("users.remove", { userId: user.id });

      assert.deepStrictEqual(
        yield* askOwner("members.list", { projectId }),
        []
      );
    })
  );

  it.effect("only an owner changes users", () =>
    Effect.gen(function* () {
      const { user: owner } = yield* Owner;
      const { rpc, user } = yield* join();
      const { id: userId } = user;
      const somebody = yield* newUser;

      const outcomes = yield* Effect.all(
        [
          outcomeOf(rpc("users.create", { ...somebody, owner: true })),
          outcomeOf(rpc("users.createPasswordLink", { userId: owner.id })),
          outcomeOf(rpc("users.setOwner", { owner: true, userId })),
          outcomeOf(rpc("users.remove", { userId: owner.id })),
        ],
        { concurrency: 1 }
      );

      const names = (yield* rpc("users.list", undefined)).map(
        ({ name }) => name
      );

      assert.deepStrictEqual(outcomes, [
        "Forbidden",
        "Forbidden",
        "Forbidden",
        "Forbidden",
      ]);
      assert.includeMembers(names, [owner.name, user.name]);
    })
  );

  it.effect("changes of users are in the audit log, without a project", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { rpc, user: owner } = yield* Owner;
      const { user } = yield* invite();
      const { id: userId } = user;

      yield* rpc("users.createPasswordLink", { userId });
      yield* rpc("users.setOwner", { owner: true, userId });
      yield* rpc("users.remove", { userId });
      yield* rpc("users.rename", { name: (yield* newUser).name });

      const rows = yield* select().from(tables.auditEvents);

      const events = rows.flatMap(
        ({ actorId, event: { _tag, ...ids }, projectId }) =>
          "userId" in ids &&
          [owner.id, userId].some((id) => id === ids["userId"])
            ? [[_tag, ids["userId"], actorId, projectId]]
            : []
      );

      assert.sameDeepMembers(events, [
        ["user.created", owner.id, null, null],
        ["user.created", userId, owner.id, null],
        ["user.passwordLinkCreated", userId, owner.id, null],
        ["user.ownerSet", userId, owner.id, null],
        ["user.removed", userId, owner.id, null],
        ["user.renamed", owner.id, owner.id, null],
      ]);
    })
  );

  it.effect("everybody changes the own name", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* join();
      const { name } = yield* newUser;

      const renamed = yield* rpc("users.rename", { name });

      assert.deepStrictEqual(renamed, { ...user, name });
      assert.deepStrictEqual(yield* rpc("users.current", undefined), renamed);
    })
  );

  it.effect("an email address belongs to one user, however it is typed", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const { signIn, setPassword, link, user } = yield* invite();
      yield* setPassword(link);

      const again = yield* outcomeOf(
        rpc("users.create", {
          ...(yield* newUser),
          email: EmailSchema.make(user.email),
          owner: false,
        })
      );

      assert.strictEqual(again, "EmailTaken");
      assert.strictEqual(yield* signIn(user.email.toUpperCase()), 200);
    })
  );

  it.effect("changes of a user that does not exist fail", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const userId = UserIdSchema.make(SecureRandom.uuidV7Unsafe());

      const outcomes = yield* Effect.all(
        [
          outcomeOf(rpc("users.createPasswordLink", { userId })),
          outcomeOf(rpc("users.setOwner", { owner: true, userId })),
          outcomeOf(rpc("users.setOwner", { owner: false, userId })),
          outcomeOf(rpc("users.remove", { userId })),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, [
        "UserNotFound",
        "UserNotFound",
        "UserNotFound",
        "UserNotFound",
      ]);
    })
  );
});

onEachDatabase(SlowInstallation, (it) => {
  it.effect("somebody who loses the owner role cannot take it back", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* join("owner");
      const { id: userId } = user;

      yield* Effect.all(
        [
          outcomeOf(askOwner("users.setOwner", { owner: false, userId })),
          outcomeOf(rpc("users.setOwner", { owner: true, userId })).pipe(
            Effect.delay("20 millis")
          ),
        ],
        { concurrency: "unbounded" }
      );

      assert.isFalse((yield* rpc("users.current", undefined)).owner);
    })
  );

  it.effect("of two links at the same time, one works", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const { setPassword, user } = yield* invite();

      const links = yield* Effect.replicateEffect(
        rpc("users.createPasswordLink", { userId: user.id }),
        2,
        { concurrency: "unbounded" }
      );

      const statuses = yield* Effect.forEach(
        links,
        (link) => setPassword(link),
        { concurrency: 1 }
      );

      assert.sameMembers(statuses, [200, 400]);
    })
  );

  it.effect("a removed user stays out of every project", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const { id: userId } = (yield* invite()).user;

      const { id: projectId } = yield* rpc("projects.create", {
        ...shop,
        name: (yield* newUser).name,
      });

      const addToProject = outcomeOf(
        rpc("members.set", { role: "viewer", projectId, userId })
      );

      const [, removed] = yield* Effect.all(
        [
          addToProject,
          outcomeOf(rpc("users.remove", { userId })).pipe(
            Effect.delay("10 millis")
          ),
        ],
        { concurrency: "unbounded" }
      );

      assert.strictEqual(removed, "Success");
      assert.deepStrictEqual(yield* rpc("members.list", { projectId }), []);
      assert.strictEqual(yield* addToProject, "UserNotFound");
    })
  );
});

const names = ["ann", "bob", "cleo"] as const;

const accountOf = (name: string) => ({
  email: EmailSchema.make(`${name}@example.com`),
  name: NameSchema.make(name),
});

const roleOf = (user: typeof UserSchema.Type | undefined) => {
  if (user === undefined) {
    return "Outside";
  }

  return user.owner ? "Owner" : "Member";
};

onEachDatabase(Users.layer.pipe(Layer.provide(holdTransactionsOpen)), (it) => {
  it.effect("changes of owners at the same time follow the model", () =>
    Effect.gen(function* () {
      const users = yield* Users;
      yield* users.setUp({ ...accountOf("ann"), password });

      const userByName = Effect.map(
        users.list,
        (list) => new Map(list.map((user) => [user.name, user]))
      );

      const observe = Effect.map(userByName, (found) => ({
        roles: Record.fromEntries(
          names.map((name) => [name, roleOf(found.get(name))])
        ),
      }));

      const { strictly, together, trace } = yield* recordSteps(observe);

      const idOf = Effect.fnUntraced(function* (name: string) {
        const { id } = yield* Effect.fromNullishOr(
          (yield* userByName).get(name)
        ).pipe(Effect.orDie);

        return id;
      });

      const create = (name: string, owner: boolean) =>
        step(
          "invite",
          [name, owner],
          outcomeOf(users.create({ ...accountOf(name), owner }))
        );

      const setOwner = (name: string, owner: boolean) =>
        Effect.flatMap(idOf(name), (userId) =>
          outcomeOf(users.setOwner({ owner, userId }))
        );

      const promote = (name: string) =>
        step("promote", [name], setOwner(name, true));

      const demote = (name: string) =>
        step("take", [name, "Member"], setOwner(name, false));

      const remove = (name: string) =>
        step(
          "take",
          [name, "Outside"],
          Effect.flatMap(idOf(name), (id) => outcomeOf(users.remove(id)))
        );

      yield* together(demote("ann"));
      yield* together(create("bob", true));
      yield* together(demote("ann"), demote("bob"));
      yield* together(promote("ann"), promote("bob"));
      yield* together(create("cleo", true));
      yield* together(remove("ann"), demote("bob"), remove("cleo"));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/owners.spock", {
          ...strictly,
          model: "locked",
          requireActions: ["invite", "promote", "take"],
        })
      );
    })
  );
});
