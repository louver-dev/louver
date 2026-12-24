import { assert } from "@effect/vitest";
import { ProjectIdSchema } from "@louver/contracts/id";
import { NameSchema } from "@louver/contracts/text";
import { Projects } from "@louver/server/projects";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  createProject,
  named,
  newId,
  outcomeOf,
} from "../setup/shop.ts";

onEachDatabase(Services, (it) => {
  it.effect("creates, renames and deletes a project", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const first = yield* createProject;
      const second = yield* createProject;
      const renamed = { ...first, name: NameSchema.make("Shop") };

      assert.deepStrictEqual(
        yield* projects.rename({ name: renamed.name, projectId: first.id }),
        renamed
      );
      assert.deepStrictEqual((yield* projects.list).slice(-2), [
        renamed,
        second,
      ]);

      yield* projects.delete(second.id);

      assert.deepStrictEqual((yield* projects.list).at(-1), renamed);
    })
  );

  it.effect("a key belongs to one project", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const { key } = yield* createProject;

      assert.strictEqual(
        yield* outcomeOf(projects.create(named(key))),
        "KeyTaken"
      );
    })
  );

  it.effect("a missing project is not found", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const projectId = ProjectIdSchema.make(yield* newId);
      const { name } = named("shop");

      assert.deepStrictEqual(
        yield* Effect.all(
          [
            outcomeOf(projects.rename({ name, projectId })),
            outcomeOf(projects.delete(projectId)),
          ],
          { concurrency: 1 }
        ),
        ["ProjectNotFound", "ProjectNotFound"]
      );
    })
  );
});
