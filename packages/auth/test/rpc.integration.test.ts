import { assert } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";

import { Owner, join, newUser } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("everybody learns their own role, an owner only as a member", () =>
    Effect.gen(function* () {
      const { rpc, user: owner } = yield* Owner;
      const { rpc: askMember, user: member } = yield* join();

      const { id: projectId } = yield* rpc("projects.create", {
        key: EntityKeySchema.make("shop"),
        name: (yield* newUser).name,
      });

      const beforeMember = yield* outcomeOf(
        askMember("members.ownRole", { projectId })
      );

      const beforeOwner = yield* rpc("members.ownRole", { projectId });

      yield* rpc("members.set", {
        projectId,
        role: "editor",
        userId: member.id,
      });

      yield* rpc("members.set", {
        projectId,
        role: "viewer",
        userId: owner.id,
      });

      const ofMember = yield* askMember("members.ownRole", { projectId });
      const ofOwner = yield* rpc("members.ownRole", { projectId });

      assert.deepStrictEqual(
        { beforeMember, beforeOwner, ofMember, ofOwner },
        {
          beforeMember: "ProjectNotFound",
          beforeOwner: { userId: owner.id },
          ofMember: { role: "editor", userId: member.id },
          ofOwner: { role: "viewer", userId: owner.id },
        }
      );
    })
  );
});
