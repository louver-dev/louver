import { assert } from "@effect/vitest";
import type { ProjectId } from "@louver/contracts/id";
import { SameSchema } from "@louver/contracts/list/answer";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Access } from "@louver/server/access";
import { onEachDatabase } from "@louver/server/test-databases";
import { newId, outcomeOf } from "@louver/server/test-shop";
import { not } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { ProjectPeople } from "#auth/user-list/project-people.ts";
import { Services, connectUser } from "#test/setup/connected-user.ts";
import type { Owner } from "#test/setup/installation.ts";
import { invite, openBrowser } from "#test/setup/installation.ts";
import { createTeam } from "#test/setup/team.ts";

const idsOf = Arr.map(({ id }: { readonly id: string }) => id);

const newUserId = Effect.map(newId, (id) => UserIdSchema.make(id));

type Browser = Pick<Owner["Service"], "rpc">;

const searchIn = (projectId: ProjectId, query = "") =>
  ({ projectId, query, language: "en", rows: 6400 }) as const;

const pageFor = Effect.fnUntraced(function* (
  { rpc }: Browser,
  question: ReturnType<typeof searchIn>
) {
  const answer = yield* rpc("users.ofProject", question);

  return yield* Predicate.isTagged(answer, "Page")
    ? Effect.succeed(answer)
    : Effect.die("Nobody named a page that is still the same");
});

onEachDatabase(Services, (it) => {
  it.effect("whoever can open a project sees who else can", () =>
    Effect.gen(function* () {
      const { browsers, projectId } = yield* createTeam;
      const { admin, editor, owner, stranger, viewer } = browsers;
      const { user: secondOwner } = yield* invite("owner");

      const rowOf = (
        { email, id, name }: typeof secondOwner,
        role?: "admin" | "editor" | "viewer"
      ) => ({
        id,
        role: Option.fromUndefinedOr(role),
        user: Option.some({ email, name }),
      });

      const seen = yield* Effect.forEach(
        [owner, admin, editor, viewer],
        (browser) => pageFor(browser, searchIn(projectId)),
        { concurrency: 1 }
      );

      const signedOut = yield* openBrowser();

      const refused = yield* Effect.forEach(
        [stranger, signedOut],
        ({ rpc }) => outcomeOf(rpc("users.ofProject", searchIn(projectId))),
        { concurrency: 1 }
      );

      const known = [
        owner.user.id,
        secondOwner.id,
        admin.user.id,
        editor.user.id,
        viewer.user.id,
        stranger.user.id,
      ];

      const expected = [
        rowOf(owner.user),
        rowOf(secondOwner),
        rowOf(admin.user, "admin"),
        rowOf(editor.user, "editor"),
        rowOf(viewer.user, "viewer"),
      ];

      for (const { rows } of seen) {
        assert.sameDeepMembers(
          Arr.filter(rows, ({ id }) => Arr.contains(known, id)),
          expected
        );
      }

      assert.deepStrictEqual(refused, ["ProjectNotFound", "Unauthorized"]);
    })
  );

  it.effect("only who can add a member learns that nobody is left to add", () =>
    Effect.gen(function* () {
      const { browsers, projectId } = yield* createTeam;
      const { admin, editor, owner, viewer } = browsers;
      const db = yield* Database;
      const { users } = yield* AuthTables;

      const answers = Effect.forEach(
        [owner, admin, editor, viewer],
        (browser) =>
          Effect.map(
            pageFor(browser, searchIn(projectId)),
            ({ isEverybodyHere }) => isEverybodyHere
          ),
        { concurrency: 1 }
      );

      const before = yield* answers;

      const others = yield* db
        .select({ userId: users.id })
        .from(users)
        .where(not(users.owner));

      yield* db
        .insert(db.tables.members)
        .values(
          Arr.map(others, ({ userId }) => ({
            projectId,
            userId,
            role: "viewer" as const,
          }))
        )
        .onConflictDoNothing();

      const after = yield* answers;

      assert.deepStrictEqual(before, [false, false, undefined, undefined]);

      assert.deepStrictEqual(after, [true, true, undefined, undefined]);
    })
  );

  it.effect("a member without an account is at the end of their project", () =>
    Effect.gen(function* () {
      const { browsers, otherProjectId, projectId } = yield* createTeam;
      const db = yield* Database;
      const here = yield* newUserId;
      const elsewhere = yield* newUserId;

      yield* db.insert(db.tables.members).values([
        { projectId, role: "editor", userId: here },
        { projectId: otherProjectId, role: "admin", userId: elsewhere },
      ]);

      const { rows } = yield* pageFor(browsers.viewer, searchIn(projectId));

      assert.deepStrictEqual(
        Arr.last(rows),
        Option.some({
          id: here,
          role: Option.some("editor" as const),
          user: Option.none(),
        })
      );

      assert.notInclude(idsOf(rows), elsewhere);
    })
  );

  it.effect("only somebody with a role in the project learns the roles", () =>
    Effect.gen(function* () {
      const { projectId } = yield* createTeam;
      const { roles } = yield* ProjectPeople;

      const outcomes = yield* Effect.forEach(
        [new Map(), new Map([[projectId, "viewer" as const]])],
        (own) =>
          outcomeOf(roles(projectId)).pipe(
            Effect.provideService(Access, { roles: Effect.succeed(own) })
          ),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, ["ProjectNotFound", "Success"]);
    }).pipe(Effect.provide(ProjectPeople.layer))
  );

  it.effect("a search looks at names and emails of this project only", () =>
    Effect.gen(function* () {
      const { browsers, projectId } = yield* createTeam;
      const { admin, editor, stranger, viewer } = browsers;

      const found = yield* Effect.forEach(
        [admin.user.name, editor.user.email, stranger.user.email],
        (query) =>
          Effect.map(
            pageFor(viewer, searchIn(projectId, query)),
            ({ count, rows }) => [count, idsOf(rows)]
          ),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(found, [
        [1, [admin.user.id]],
        [1, [editor.user.id]],
        [0, []],
      ]);
    })
  );

  it.effect("an answer stays the same until a member changes", () =>
    Effect.gen(function* () {
      const { browsers, projectId } = yield* createTeam;
      const { admin, editor, viewer } = browsers;
      const question = searchIn(projectId, editor.user.email);
      const { digest } = yield* pageFor(viewer, question);

      const again = viewer.rpc("users.ofProject", {
        ...question,
        known: digest,
      });

      yield* admin.rpc("members.set", {
        projectId,
        role: "editor",
        userId: viewer.user.id,
      });

      const before = yield* again;

      yield* admin.rpc("members.set", {
        projectId,
        role: "admin",
        userId: editor.user.id,
      });

      const after = yield* again;

      assert.deepStrictEqual(before, SameSchema.make({}));

      assert.strictEqual(after._tag, "Page");
    })
  );

  it.effect("no access token and no assistant sees the emails", () =>
    Effect.gen(function* () {
      const { browsers, projectId } = yield* createTeam;
      const { rpc, token: ofAssistant, user } = yield* connectUser();

      yield* browsers.owner.rpc("members.add", {
        projectId,
        role: "admin",
        userId: user.id,
      });

      const { secret } = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: noLimits,
        name: NameSchema.make("A script"),
      });

      const outcomes = yield* Effect.forEach(
        [secret, ofAssistant],
        Effect.fnUntraced(function* (token) {
          const client = yield* openBrowser({
            authorization: `Bearer ${Redacted.value(token)}`,
          });

          return yield* outcomeOf(
            client.rpc("users.ofProject", searchIn(projectId))
          );
        }),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, ["Unauthorized", "Unauthorized"]);
    })
  );
});
