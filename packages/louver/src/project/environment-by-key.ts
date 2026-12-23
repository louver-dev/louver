import type { EnvironmentRefSchema } from "@louver/contracts/environment";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import * as Effect from "effect/Effect";

/** The keys of a project and of one of its environments. */
export interface EnvironmentKeys {
  readonly environment: string;
  readonly project: string;
}

const named = (key: string) => ({
  key: EntityKeySchema.make(key),
  name: NameSchema.make(key),
});

/** Makes a function that finds an environment by its keys. If the project or the environment does not exist, the function creates it. */
export const makeEnvironmentByKey = Effect.gen(function* () {
  const environments = yield* Environments;
  const projects = yield* Projects;

  return Effect.fn("environmentByKey")(
    function* (keys: EnvironmentKeys) {
      const project = named(keys.project);
      const environment = named(keys.environment);

      const { id: projectId } =
        (yield* projects.list).find(({ key }) => key === project.key) ??
        (yield* projects.create(project));

      const { id: environmentId } =
        (yield* environments.list(projectId)).find(
          ({ key }) => key === environment.key
        ) ?? (yield* environments.create({ ...environment, projectId }));

      return {
        environmentId,
        projectId,
      } satisfies typeof EnvironmentRefSchema.Type;
    },
    Effect.retry({ times: 5 }),
    Effect.orDie
  );
});
