import { assert } from "@effect/vitest";
import type { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import { EntityKeySchema } from "@louver/contracts/key";
import { EmailSchema, UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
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
import * as Predicate from "effect/Predicate";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { Owner, invite, join, newUser } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";
import { memberIdsIn } from "#test/setup/team.ts";

const shop = { key: EntityKeySchema.make("shop") };

const usersFrom = (rpc: Owner["Service"]["rpc"]) =>
  Effect.map(
    rpc("users.page", { language: "en", query: "", rows: 6400 }),
    (answer) => (Predicate.isTagged(answer, "Page") ? answer.rows : [])
  );

const projectsSeenBy = Effect.fnUntraced(function* (
  rpc: Owner["Service"]["rpc"]
) {
  const answer = yield* rpc("projects.page", { query: "", rows: 10 });

  return yield* Predicate.isTagged(answer, "Page")
    ? Effect.succeed(Struct.pick(answer, ["rows", "total"]))
    : Effect.die("Nobody named a page that is still the same");
});

onSqlite(InstallationWithOwner, (it) => {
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

      const seenWithoutRole = yield* projectsSeenBy(rpc);
      const creation = yield* outcomeOf(rpc("projects.create", input));

      assert.deepStrictEqual(seenWithoutRole, { rows: [], total: 0 });

      assert.strictEqual(creation, "Forbidden");

      yield* askOwner("members.set", {
        projectId,
        role: "viewer",
        userId: user.id,
      });

      const seenAsViewer = yield* projectsSeenBy(rpc);
      const deletion = yield* outcomeOf(rpc("projects.delete", { projectId }));

      assert.deepStrictEqual(seenAsViewer, { rows: [project], total: 1 });

      assert.strictEqual(deletion, "Forbidden");

      yield* askOwner("users.remove", { userId: user.id });

      const membersLeft = yield* memberIdsIn(projectId);

      assert.deepStrictEqual(membersLeft, []);
    })
  );

  it.effect("only somebody who sees the project can maintain its flag", () =>
    Effect.gen(function* () {
      const { rpc, user: owner } = yield* Owner;
      const { user: viewer } = yield* invite();
      const { user: stranger } = yield* invite();
      const projectKey = yield* newId;

      const { id: projectId } = yield* rpc(
        "projects.create",
        named(projectKey)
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

  it.effect("only an owner changes others, and everybody the own name", () =>
    Effect.gen(function* () {
      const { rpc: askOwner, user: owner } = yield* Owner;
      const { createLink, rpc, user } = yield* join();
      const { id: userId } = user;
      const somebody = yield* newUser;

      const outcomes = yield* Effect.all(
        [
          outcomeOf(
            rpc("users.create", { ...somebody, language: "en", owner: true })
          ),
          outcomeOf(createLink(owner.id)),
          outcomeOf(rpc("users.setOwner", { owner: true, userId })),
          outcomeOf(rpc("users.remove", { userId: owner.id })),
        ],
        { concurrency: 1 }
      );

      const renamed = yield* rpc("users.rename", { name: somebody.name });
      const current = yield* rpc("users.current", undefined);
      const listed = yield* usersFrom(askOwner);
      const ids = Arr.map(listed, ({ id }) => id);

      assert.deepStrictEqual(outcomes, [
        "Forbidden",
        "Forbidden",
        "Forbidden",
        "Forbidden",
      ]);

      assert.deepStrictEqual(renamed, { ...user, name: somebody.name });

      assert.deepStrictEqual(current, renamed);

      assert.includeMembers(ids, [owner.id, userId]);
    })
  );

  it.effect(
    "the audit log has the changes of users with their names at that time",
    () =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { createLink, rpc, user: owner } = yield* Owner;
        const { user } = yield* invite();
        const { id: userId } = user;

        yield* createLink(userId);

        yield* rpc("users.setOwner", { owner: true, userId });

        yield* rpc("users.remove", { userId });

        const { name } = yield* newUser;

        yield* rpc("users.rename", { name });

        const rows = yield* db.select().from(db.tables.auditEvents);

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
          ["user.signedIn", owner.name, owner.id, owner.name, null],
          ["user.created", user.name, owner.id, owner.name, null],
          ["user.passwordLinkCreated", user.name, owner.id, owner.name, null],
          ["user.ownerSet", user.name, owner.id, owner.name, null],
          ["user.removed", user.name, owner.id, owner.name, null],
          ["user.renamed", name, owner.id, name, null],
        ]);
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
          language: "en",
          owner: false,
        })
      );

      const statusInCapitals = yield* signIn(Str.toUpperCase(user.email));

      assert.strictEqual(again, "EmailTaken");

      assert.strictEqual(statusInCapitals, 200);
    })
  );

  it.effect("changes of a user that does not exist fail", () =>
    Effect.gen(function* () {
      const { createLink, rpc } = yield* Owner;
      const userId = UserIdSchema.make(SecureRandom.uuidV7Unsafe());

      const outcomes = yield* Effect.all(
        [
          outcomeOf(createLink(userId)),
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

onSqlite(InstallationWithOwner, (it) => {
  it.effect("an owner counts once they can sign in", () =>
    Effect.gen(function* () {
      const { createLink, rpc, user: owner } = yield* Owner;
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

      const whoCanSignIn = usersFrom(rpc).pipe(
        Effect.map(Arr.filter(({ canSignIn }) => canSignIn)),
        Effect.map(Arr.map(({ id }) => id))
      );

      const forWithdrawn = yield* outcomes(withdrawn.id);

      assert.deepStrictEqual(forWithdrawn, ["Success", "Success"]);

      yield* createLink(owner.id);

      const forLastOwner = yield* outcomes(owner.id);
      const beforePassword = yield* whoCanSignIn;

      assert.deepStrictEqual(forLastOwner, ["LastOwner", "LastOwner"]);

      assert.deepStrictEqual(beforePassword, [owner.id]);

      yield* setPassword(link);

      const afterPassword = yield* whoCanSignIn;

      const removal = yield* outcomeOf(
        rpc("users.remove", { userId: owner.id })
      );

      assert.sameMembers(afterPassword, [owner.id, invited.id]);

      assert.strictEqual(removal, "Success");
    })
  );
});
