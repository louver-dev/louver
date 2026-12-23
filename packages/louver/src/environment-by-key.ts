import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import { Effect } from "effect";

const named = (key: string) => ({
  key: EntityKeySchema.make(key),
  name: NameSchema.make(key),
});

/** Finds the environment, or creates it at the first start. Several processes may start at once, so a lost race looks again. */
export const environmentByKey = Effect.fnUntraced(
  function* ({
    environment,
    project,
  }: {
    readonly environment: string;
    readonly project: string;
  }) {
    const environments = yield* Environments;
    const projects = yield* Projects;
    const isProject = named(project);
    const isEnvironment = named(environment);

    const { id: projectId } =
      (yield* projects.list).find(({ key }) => key === isProject.key) ??
      (yield* projects.create(isProject));

    return (
      (yield* environments.list(projectId)).find(
        ({ key }) => key === isEnvironment.key
      ) ?? (yield* environments.create({ ...isEnvironment, projectId }))
    );
  },
  Effect.retry({ times: 5 }),
  Effect.orDie
);
