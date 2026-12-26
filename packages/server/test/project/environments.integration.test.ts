import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { Database } from "@louver/db/database";
import { Environments } from "@louver/server/environments";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "../setup/databases.ts";
import { Services, createProject, named, outcomeOf } from "../setup/shop.ts";

onEachDatabase(Services, (it) => {
  it.effect("creates, renames and deletes an environment", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { id: projectId } = yield* createProject;

      assert.deepStrictEqual(yield* environments.list(projectId), []);

      const staging = yield* environments.create({
        ...named("staging"),
        projectId,
      });

      const production = yield* environments.create({
        ...named("production"),
        projectId,
      });

      assert.strictEqual(
        yield* outcomeOf(
          environments.create({ ...named("production"), projectId })
        ),
        "KeyTaken"
      );

      const live = { ...production, name: NameSchema.make("Live") };

      assert.deepStrictEqual(
        yield* environments.rename({
          environmentId: production.id,
          name: live.name,
          projectId,
        }),
        live
      );

      assert.deepStrictEqual(yield* environments.list(projectId), [
        staging,
        live,
      ]);

      yield* environments.delete({ environmentId: staging.id, projectId });

      assert.deepStrictEqual(yield* environments.list(projectId), [live]);
    })
  );

  it.effect("two environments of a project never get the same name", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { id: projectId } = yield* createProject;
      const { id: otherId } = yield* createProject;

      const create = (key: string, name: string, inProject = projectId) =>
        environments.create({
          ...named(key),
          name: NameSchema.make(name),
          projectId: inProject,
        });

      const production = yield* create("production", "Production");
      const staging = yield* create("staging", "Staging");
      const ref = { environmentId: staging.id, projectId };

      const rename = (name: string) =>
        outcomeOf(environments.rename({ ...ref, name: NameSchema.make(name) }));

      assert.deepStrictEqual(
        yield* Effect.all(
          [
            outcomeOf(create("live", " production ")),
            rename("PRODUCTION"),
            rename("staging"),
            outcomeOf(create("production", "Production", otherId)),
          ],
          { concurrency: 1 }
        ),
        ["NameTaken", "NameTaken", "Success", "Success"]
      );

      assert.deepStrictEqual(yield* environments.list(projectId), [
        production,
        { ...staging, name: NameSchema.make("staging") },
      ]);
    })
  );

  it.effect("two environments that had the same name before still work", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const environments = yield* Environments;
      const { id: projectId } = yield* createProject;

      const first = yield* environments.create({
        ...named("first"),
        projectId,
      });

      const second = yield* environments.create({
        ...named("second"),
        projectId,
      });

      yield* db
        .update(db.tables.environments)
        .set({ name: first.name })
        .where(eq(db.tables.environments.id, second.id));

      const ref = { environmentId: second.id, projectId };

      assert.deepStrictEqual(
        yield* Effect.all(
          [
            outcomeOf(environments.setAdminsOnly({ ...ref, adminsOnly: true })),
            outcomeOf(environments.rename({ ...ref, name: first.name })),
            outcomeOf(environments.rename({ ...ref, name: second.name })),
          ],
          { concurrency: 1 }
        ),
        ["Success", "Success", "Success"]
      );
    })
  );

  it.effect("an environment is out of reach of other projects", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { id: ownerId } = yield* createProject;
      const { id: projectId } = yield* createProject;

      const production = yield* environments.create({
        ...named("production"),
        projectId: ownerId,
      });

      const ref = { environmentId: production.id, projectId };

      assert.deepStrictEqual(
        yield* Effect.all(
          [
            outcomeOf(
              environments.rename({ ...ref, name: NameSchema.make("Mine") })
            ),
            outcomeOf(environments.delete(ref)),
          ],
          { concurrency: 1 }
        ),
        ["EnvironmentNotFound", "EnvironmentNotFound"]
      );

      assert.deepStrictEqual(yield* environments.list(ownerId), [production]);
    })
  );
});
