import { assert, expect } from "@effect/vitest";
import { Users } from "@louver/auth/users";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import type { UserSchema } from "@louver/contracts/user";
import { EmailSchema } from "@louver/contracts/user";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import {
  holdTransactionsOpen,
  recordSteps,
  step,
} from "@louver/server/test-trace";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";

import {
  Owner,
  invite,
  join,
  newUser,
  password,
} from "../../setup/installation.ts";
import { SlowInstallation } from "../../setup/node.ts";

const shop = { key: EntityKeySchema.make("shop") };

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
