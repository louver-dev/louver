import { assert } from "@effect/vitest";
import type { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import { EntityKeySchema } from "@louver/contracts/key";
import { EmailSchema, UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import {
  checkout,
  details,
  named,
  newId,
  outcomeOf,
} from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { Owner, invite, join, newUser } from "../setup/installation.ts";
import { InstallationWithOwner } from "../setup/node.ts";

const shop = { key: EntityKeySchema.make("shop") };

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

  it.effect("only somebody who sees the project can maintain its flag", () =>
    Effect.gen(function* () {
      const { rpc, user: owner } = yield* Owner;
      const { user: viewer } = yield* invite();
      const { user: stranger } = yield* invite();

      const { id: projectId } = yield* rpc(
        "projects.create",
        named(yield* newId)
      );

      yield* rpc("members.set", {
        projectId,
        role: "viewer",
        userId: viewer.id,
      });

      const createFor = (maintainerId: typeof viewer.id) =>
        rpc("flags.create", { ...checkout, maintainerId, projectId });

      const refused = yield* Effect.all(
        [
          outcomeOf(createFor(stranger.id)),
          outcomeOf(createFor(UserIdSchema.make("nobody we know"))),
        ],
        { concurrency: 1 }
      );

      const { id: flagId } = yield* createFor(viewer.id);

      const update = (
        expectedRevision: number,
        changes: Partial<typeof FlagDetailsSchema.Type>
      ) =>
        outcomeOf(
          rpc("flags.update", {
            ...details,
            ...changes,
            expectedRevision,
            flagId,
            projectId,
          })
        );

      yield* rpc("users.remove", { userId: viewer.id });

      const outcomes = yield* Effect.all(
        [
          update(1, { maintainerId: viewer.id, tags: ["new"] }),
          update(2, { maintainerId: stranger.id }),
          update(2, { maintainerId: owner.id }),
          update(3, { maintainerId: viewer.id }),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(refused, ["InvalidFlag", "InvalidFlag"]);

      assert.deepStrictEqual(outcomes, [
        "Success",
        "InvalidFlag",
        "Success",
        "InvalidFlag",
      ]);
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

      const ids = Arr.map(yield* rpc("users.list", undefined), ({ id }) => id);

      assert.deepStrictEqual(outcomes, [
        "Forbidden",
        "Forbidden",
        "Forbidden",
        "Forbidden",
      ]);

      assert.includeMembers(ids, [owner.id, userId]);
    })
  );

  it.effect(
    "the audit log has the changes of users with their names at that time",
    () =>
      Effect.gen(function* () {
        const { select, tables } = yield* Database;
        const { rpc, user: owner } = yield* Owner;
        const { user } = yield* invite();
        const { id: userId } = user;

        yield* rpc("users.createPasswordLink", { userId });

        yield* rpc("users.setOwner", { owner: true, userId });

        yield* rpc("users.remove", { userId });

        const { name } = yield* newUser;

        yield* rpc("users.rename", { name });

        const rows = yield* select().from(tables.auditEvents);

        const events = Arr.flatMap(
          rows,
          ({ actorId, actorName, event, projectId }) =>
            Arr.contains([owner.id, userId], event["userId"])
              ? [
                  [
                    event["_tag"],
                    event["userName"],
                    actorId,
                    actorName,
                    projectId,
                  ],
                ]
              : []
        );

        assert.sameDeepMembers(events, [
          ["user.created", owner.name, null, null, null],
          ["user.created", user.name, owner.id, owner.name, null],
          ["user.passwordLinkCreated", user.name, owner.id, owner.name, null],
          ["user.ownerSet", user.name, owner.id, owner.name, null],
          ["user.removed", user.name, owner.id, owner.name, null],
          ["user.renamed", name, owner.id, name, null],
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

      assert.strictEqual(yield* signIn(Str.toUpperCase(user.email)), 200);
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
          outcomeOf(rpc("users.remove", { userId })),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, [
        "UserNotFound",
        "UserNotFound",
        "UserNotFound",
      ]);
    })
  );
});

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("an owner counts once they can sign in", () =>
    Effect.gen(function* () {
      const { rpc, user: owner } = yield* Owner;
      const { user: withdrawn } = yield* invite("owner");
      const { link, setPassword, user: invited } = yield* invite("owner");

      const outcomes = (userId: typeof owner.id) =>
        Effect.all(
          [
            outcomeOf(rpc("users.setOwner", { owner: false, userId })),
            outcomeOf(rpc("users.remove", { userId })),
          ],
          { concurrency: 1 }
        );

      const whoCanSignIn = rpc("users.list", undefined).pipe(
        Effect.map(Arr.filter(({ canSignIn }) => canSignIn)),
        Effect.map(Arr.map(({ id }) => id))
      );

      assert.deepStrictEqual(yield* outcomes(withdrawn.id), [
        "Success",
        "Success",
      ]);

      yield* rpc("users.createPasswordLink", { userId: owner.id });

      assert.deepStrictEqual(yield* outcomes(owner.id), [
        "LastOwner",
        "LastOwner",
      ]);

      assert.deepStrictEqual(yield* whoCanSignIn, [owner.id]);

      yield* setPassword(link);

      assert.deepStrictEqual(yield* whoCanSignIn, [owner.id, invited.id]);

      assert.strictEqual(
        yield* outcomeOf(rpc("users.remove", { userId: owner.id })),
        "Success"
      );
    })
  );
});
