import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { Environments } from "@louver/server/environments";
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
