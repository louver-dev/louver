import { assert, expect } from "@effect/vitest";
import { Users } from "@louver/auth/users";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import type { UserSchema } from "@louver/contracts/user/user";
import { columnsWith } from "@louver/db/test-find-text";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { recordSteps, step } from "@louver/server/test-trace";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";

import { UserList } from "#auth/user-list/user-list.ts";
import {
  Owner,
  invite,
  join,
  newUser,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import { InstallationWithOwner, SlowSetup } from "#test/setup/node.ts";
import { memberIdsIn } from "#test/setup/team.ts";

const shop = { key: EntityKeySchema.make("shop") };

const names = ["ann", "bob", "cleo"] as const;

const accountOf = (name: string) => ({
  email: EmailSchema.make(`${name}@example.com`),
  name: NameSchema.make(name),
});

const roleOf = (user: Pick<typeof UserSchema.Type, "owner"> | undefined) => {
  if (user === undefined) {
    return "Outside";
  }

  return user.owner ? "Owner" : "Member";
};

onSqlite(InstallationWithOwner.pipe(Layer.provideMerge(Overtaking)), (it) => {
  it.effect("a user whom an owner removes during the sign-in stays out", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { user } = yield* join();
      const { rpc, signIn } = yield* openBrowser();

      const outcomes = yield* overtake({
        before: 'insert into "louver_sessions"',
        first: signIn(user.email),
        second: outcomeOf(askOwner("users.remove", { userId: user.id })),
      });

      const answer = yield* outcomeOf(rpc("users.current", undefined));

      assert.deepStrictEqual(outcomes, [
        HttpStatus.fromLiteral("Unauthorized"),
        "Success",
      ]);

      assert.strictEqual(answer, "Unauthorized");
    })
  );

  it.effect("a sign-in does not bring back the name of a removed user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { user } = yield* join();
      const { signIn } = yield* openBrowser();

      const [, removal] = yield* overtake({
        before: "transaction",
        first: signIn(user.email),
        second: outcomeOf(
          askOwner("users.removeWithName", { userId: user.id })
        ),
      });

      const places = yield* columnsWith(user.name);

      assert.strictEqual(removal, "Success");

      assert.deepStrictEqual(places, []);
    })
  );

  it.effect("a removed user stays out of every project", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;

      const { id: projectId } = yield* rpc("projects.create", {
        ...shop,
        name: (yield* newUser).name,
      });

      for (const call of ["members.add", "members.set"] as const) {
        const { id: userId } = (yield* invite()).user;

        const addToProject = outcomeOf(
          rpc(call, { role: "viewer", projectId, userId })
        );

        const outcomes = yield* overtake({
          before: "transaction",
          first: addToProject,
          second: outcomeOf(rpc("users.remove", { userId })),
        });

        const membersLeft = yield* memberIdsIn(projectId);
        const addedAfterRemoval = yield* addToProject;

        assert.deepStrictEqual(outcomes, ["UserNotFound", "Success"]);

        assert.deepStrictEqual(membersLeft, []);

        assert.strictEqual(addedAfterRemoval, "UserNotFound");
      }
    })
  );

  it.effect("an owner who loses the role meanwhile saves nothing", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* join("owner");
      const { id: userId } = user;

      const outcomes = yield* overtake({
        before: "transaction",
        first: outcomeOf(rpc("users.setOwner", { owner: true, userId })),
        second: outcomeOf(askOwner("users.setOwner", { owner: false, userId })),
      });

      const { owner } = yield* rpc("users.current", undefined);

      assert.deepStrictEqual(outcomes, ["Forbidden", "Success"]);

      assert.isFalse(owner);
    })
  );
});

const SlowWithList = UserList.layer.pipe(Layer.provideMerge(SlowSetup));

onSqlite(SlowWithList, (it) => {
  it.effect("changes of owners at the same time follow the model", () =>
    Effect.gen(function* () {
      const users = yield* Users;
      const { setPassword } = yield* openBrowser();

      yield* users.setUp({ ...accountOf("ann"), password });

      const { page } = yield* UserList;

      const userByName = Effect.map(
        page({ language: "en", query: "", rows: 50 }),
        (list) =>
          new Map(
            Arr.map("rows" in list ? list.rows : [], (user) => [
              user.name,
              user,
            ])
          )
      );

      const observe = Effect.map(userByName, (found) => ({
        can_sign_in: Record.fromEntries(
          Arr.map(names, (name) => [name, found.get(name)?.canSignIn ?? false])
        ),
        roles: Record.fromEntries(
          Arr.map(names, (name) => [name, roleOf(found.get(name))])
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
          outcomeOf(users.create({ ...accountOf(name), language: "en", owner }))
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

      yield* together(demote("ann"));

      const { link } = yield* users.createPasswordLink({
        language: "en",
        userId: yield* idOf("bob"),
      });

      yield* together(
        step(
          "set_password",
          ["bob"],
          Effect.map(setPassword(link), (status) =>
            status === 200 ? "Success" : `status ${status}`
          )
        ),
        demote("ann")
      );

      yield* together(promote("ann"));

      yield* together(demote("ann"), demote("bob"));

      yield* together(promote("ann"), promote("bob"));

      yield* together(create("cleo", true));

      yield* together(remove("ann"), demote("bob"), remove("cleo"));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/owners.spock", {
          ...strictly,
          model: "locked",
          requireActions: ["invite", "promote", "set_password", "take"],
        })
      );
    })
  );
});
