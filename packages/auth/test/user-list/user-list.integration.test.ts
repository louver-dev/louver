import { assert } from "@effect/vitest";
import { SameSchema } from "@louver/contracts/list/answer";
import { onEachDatabase } from "@louver/server/test-databases";
import { named, newId, outcomeOf } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Struct from "effect/Struct";

import { Owner, invite, join, newUser } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const everybody = { language: "en", query: "", rows: 50 } as const;

const pageOf = Effect.fnUntraced(function* (
  question: Partial<Record<"known" | "query", string>> & {
    readonly rows?: number;
  }
) {
  const { rpc } = yield* Owner;

  const answer = yield* rpc("users.page", { ...everybody, ...question });

  return yield* Predicate.isTagged(answer, "Page")
    ? Effect.succeed(answer)
    : Effect.die("The page is still the same");
});

const createProject = Effect.gen(function* () {
  const { rpc } = yield* Owner;
  const key = yield* newId;

  return yield* rpc("projects.create", named(key));
});

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("a user on the page has only their own roles", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const { user } = yield* invite();
      const { user: other } = yield* invite();
      const first = yield* createProject;
      const second = yield* createProject;
      const third = yield* createProject;

      yield* Effect.forEach(
        [
          { project: third, role: "viewer", userId: user.id },
          { project: second, role: "viewer", userId: user.id },
          { project: first, role: "editor", userId: user.id },
          { project: first, role: "admin", userId: other.id },
        ] as const,
        ({ project, ...member }) =>
          rpc("members.add", { ...member, projectId: project.id }),
        { concurrency: 1 }
      );

      const { count, rows } = yield* pageOf({ query: user.email });

      assert.strictEqual(count, 1);

      assert.deepStrictEqual(rows, [
        {
          ...user,
          canSignIn: false,
          moreRoles: 0,
          roles: [
            { project: first.name, role: "editor" },
            { project: second.name, role: "viewer" },
            { project: third.name, role: "viewer" },
          ],
        },
      ]);
    })
  );

  it.effect("a long page has the roles of everybody on it", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const { id: projectId, name: project } = yield* createProject;

      const members = yield* Effect.forEach(
        Arr.range(1, 101),
        Effect.fnUntraced(function* () {
          const one = yield* newUser;

          const { user } = yield* rpc("users.create", {
            ...one,
            language: "en",
            owner: false,
          });

          const userId = user.id;

          yield* rpc("members.add", { projectId, userId, role: "viewer" });

          return userId;
        }),
        { concurrency: 10 }
      );

      const { rows } = yield* pageOf({ rows: 6400 });
      const added = Arr.filter(rows, ({ id }) => Arr.contains(members, id));

      assert.deepStrictEqual(
        Arr.map(added, ({ roles }) => roles),
        Arr.map(members, () => [{ project, role: "viewer" as const }])
      );
    })
  );

  it.effect("a page stays the same until something on it changes", () =>
    Effect.gen(function* () {
      const { rpc } = yield* Owner;
      const { user } = yield* invite();
      const { id: projectId } = yield* createProject;
      const question = { ...everybody, query: user.email };

      const { digest } = yield* pageOf(question);

      const known = { ...question, known: digest };
      const again = yield* rpc("users.page", known);

      yield* rpc("members.add", {
        projectId,
        role: "viewer",
        userId: user.id,
      });

      const { rows } = yield* pageOf(known);

      assert.deepStrictEqual(again, SameSchema.make({}));

      assert.deepStrictEqual(
        Arr.map(rows, ({ roles }) => roles.length),
        [1]
      );
    })
  );
});

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("names the only owner who can sign in, whatever it finds", () =>
    Effect.gen(function* () {
      const { user: owner } = yield* Owner;
      const { link, setPassword, user } = yield* invite("owner");

      const lastOwner = pageOf({ query: user.email }).pipe(
        Effect.map((page) => page.lastOwner)
      );

      const whileInvited = yield* lastOwner;

      yield* setPassword(link);

      const afterPassword = yield* lastOwner;

      assert.deepStrictEqual(
        [whileInvited, afterPassword],
        [Option.some(Struct.pick(owner, ["id", "name"])), Option.none()]
      );
    })
  );

  it.effect("only an owner sees the page", () =>
    Effect.gen(function* () {
      const { rpc } = yield* join();

      const outcome = yield* outcomeOf(rpc("users.page", everybody));

      assert.strictEqual(outcome, "Forbidden");
    })
  );
});
