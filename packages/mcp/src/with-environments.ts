import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import type { Environments } from "@louver/server/environments";
import * as Effect from "effect/Effect";

import type { ServerError } from "./refused.ts";
import { refuse } from "./refused.ts";

/**
 * Adds what each environment of a project has for a flag or a segment.
 *
 * @param environments - The environments of the server.
 * @returns A function that takes the key of the project, the flag or segment, and an effect that reads one environment.
 */
export const withEnvironmentsIn =
  (environments: Environments["Service"]) =>
  <
    Item extends Pick<typeof EnvironmentRefSchema.Type, "projectId">,
    A extends object,
  >(
    project: string,
    item: Item,
    read: (
      ref: typeof EnvironmentRefSchema.Type
    ) => Effect.Effect<A, ServerError>
  ) =>
    environments.list(item.projectId).pipe(
      Effect.flatMap(
        Effect.forEach(
          ({ id: environmentId, key }) =>
            Effect.map(
              read({ environmentId, projectId: item.projectId }),
              (found) => ({ ...found, environment: key })
            ),
          { concurrency: "unbounded" }
        )
      ),
      Effect.mapBoth({
        onFailure: refuse(project),
        onSuccess: (found) => ({ ...item, environments: found }),
      })
    );
