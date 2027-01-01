import { assert } from "@effect/vitest";
import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { SameSchema } from "@louver/contracts/list/answer";
import { NameSchema } from "@louver/contracts/text";
import { Access } from "@louver/server/access";
import { Members } from "@louver/server/members";
import { Projects } from "@louver/server/projects";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { ProjectList } from "#server/project-list/project-list.ts";
import { onSqlite } from "#test/setup/databases.ts";
import { Services, createProject, newUser } from "#test/setup/shop.ts";

const everything = { query: "", rows: 50 };

const viewerOf = Effect.fnUntraced(function* (
  ...projectIds: readonly ProjectId[]
) {
  const members = yield* Members;
  const userId = yield* newUser;

  yield* Effect.forEach(
    projectIds,
    (projectId) => members.set({ role: "viewer", projectId, userId }),
    { concurrency: 1, discard: true }
  );

  return { roles: members.rolesOf(userId) };
});

onSqlite(ProjectList.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect("somebody finds only the projects that they can see", () =>
    Effect.gen(function* () {
      const list = yield* ProjectList;
      const own = yield* createProject;
      const other = yield* createProject;
      const viewer = yield* viewerOf(own.id);
      const stranger = yield* viewerOf();

      const seenBy = (access: (typeof Access)["Service"]) =>
        Effect.all(
          {
            page: list.page(everything),
            searched: list.page({ query: other.key, rows: 1 }),
          },
          { concurrency: 1 }
        ).pipe(Effect.provideService(Access, access));

      const { page, searched } = yield* seenBy(viewer);

      assert.deepInclude(page, { count: 1, rows: [own], total: 1 });

      assert.deepInclude(searched, { count: 0, rows: [], total: 1 });

      const { page: nothing } = yield* seenBy(stranger);

      assert.deepInclude(nothing, { count: 0, rows: [], total: 0 });

      const found = yield* list.page({ query: other.key, rows: 1 });

      assert.deepInclude(found, { count: 1, rows: [other] });
    })
  );

  it.effect("the wanted projects come first if somebody can see them", () =>
    Effect.gen(function* () {
      const list = yield* ProjectList;
      const one = yield* createProject;
      const two = yield* createProject;
      const hidden = yield* createProject;
      const viewer = yield* viewerOf(one.id, two.id);

      const [usual, withHidden, ...pages] = yield* Effect.forEach(
        [[], [hidden.id], [one.id], [two.id]],
        (first) => list.page({ ...everything, first }),
        { concurrency: 1 }
      ).pipe(Effect.provideService(Access, viewer));

      assert.deepStrictEqual(withHidden, usual);

      assert.deepInclude(pages[0], { count: 2, rows: [one, two], total: 2 });

      assert.deepInclude(pages[1], { count: 2, rows: [two, one], total: 2 });
    })
  );

  it.effect("a project without a role is like one that does not exist", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const own = yield* createProject;
      const other = yield* createProject;
      const viewer = yield* viewerOf(own.id);

      const answers = yield* Effect.forEach(
        [own.key, other.key, EntityKeySchema.make("no-such-project")],
        (key) => projects.byKey({ key }),
        { concurrency: 1 }
      ).pipe(Effect.provideService(Access, viewer));

      assert.deepStrictEqual(answers, [
        { project: Option.some(own) },
        { project: Option.none() },
        { project: Option.none() },
      ]);

      const ofOwner = yield* projects.byKey(other);

      assert.deepStrictEqual(ofOwner, { project: Option.some(other) });
    })
  );

  it.effect("does not send a page again that is still right", () =>
    Effect.gen(function* () {
      const list = yield* ProjectList;
      const projects = yield* Projects;
      const { id: projectId } = yield* createProject;
      const first = yield* list.page(everything);
      const known = "digest" in first ? first.digest : "";

      const same = yield* list.page({ ...everything, known });

      assert.deepStrictEqual(same, SameSchema.make({}));

      yield* projects.rename({ name: NameSchema.make("Shop"), projectId });

      const renamed = yield* list.page({ ...everything, known });

      assert.strictEqual(renamed._tag, "Page");
    })
  );
});
