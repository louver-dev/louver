import { EntityKeySchema } from "@louver/contracts/key";
import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import { NameSchema } from "@louver/contracts/text";
import type { Environments } from "@louver/server/environments";
import type { Projects } from "@louver/server/projects";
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

/**
 * Finds an environment by its keys. If the project or the environment does not exist, it creates it.
 *
 * @returns A function that takes the keys.
 */
export const environmentByKeyIn = ({
  environments,
  projects,
}: {
  readonly environments: Environments["Service"];
  readonly projects: Projects["Service"];
}) =>
  Effect.fn("environmentByKey")(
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
