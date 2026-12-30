import { assert } from "@effect/vitest";
import { AlreadyMember } from "@louver/contracts/project/member";
import { Members } from "@louver/server/members";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "#test/setup/databases.ts";
import { Services, createShop, newUser, outcomeOf } from "#test/setup/shop.ts";

onEachDatabase(Services, (it) => {
  it.effect("adding a member never changes the role that they have", () =>
    Effect.gen(function* () {
      const members = yield* Members;
      const { projectId } = yield* createShop;
      const userId = yield* newUser;
      const admin = { role: "admin" as const, projectId, userId };

      yield* members.add(admin);

      const refused = yield* Effect.flip(
        members.add({ ...admin, role: "viewer" })
      );

      assert.deepStrictEqual(refused, new AlreadyMember({ role: "admin" }));

      const afterRefusal = yield* members.list(projectId);

      assert.deepStrictEqual(afterRefusal, [admin]);
    })
  );

  it.effect("a member can change roles and leave every project at once", () =>
    Effect.gen(function* () {
      const members = yield* Members;
      const { projectId } = yield* createShop;
      const { projectId: otherId } = yield* createShop;
      const userId = yield* newUser;

      yield* members.set({ role: "viewer", projectId, userId });

      yield* members.set({ role: "editor", projectId, userId });

      yield* members.set({ projectId: otherId, role: "admin", userId });

      const before = yield* members.list(projectId);
      const everywhere = yield* members.listAll;

      yield* members.removeUser(userId);

      assert.deepStrictEqual(before, [{ role: "editor", projectId, userId }]);

      assert.deepStrictEqual(
        Arr.filter(everywhere, (member) => member.userId === userId),
        [
          { role: "editor", projectId, userId },
          { projectId: otherId, role: "admin", userId },
        ]
      );

      const remainingMembers = yield* members.list(projectId);

      assert.deepStrictEqual(remainingMembers, []);

      const remainingInOther = yield* members.list(otherId);

      assert.deepStrictEqual(remainingInOther, []);

      const secondRemoval = yield* outcomeOf(
        members.remove({ projectId, userId })
      );

      assert.strictEqual(secondRemoval, "MemberNotFound");
    })
  );
});
