import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import type { Management } from "@louver/effect/management";
import * as Effect from "effect/Effect";

import type { ManagementError } from "./refused.ts";
import { refuse } from "./refused.ts";

/**
 * Adds what each environment of a project has for a flag or a segment.
 *
 * @param environments - The environments of `Management`.
 * @returns A function that takes the key of the project, the flag or segment, and an effect that reads one environment.
 */
export const withEnvironmentsIn =
  (environments: Management["Service"]["environments"]) =>
  <
    Item extends Pick<typeof EnvironmentRefSchema.Type, "projectId">,
    A extends object,
  >(
    project: string,
    item: Item,
    read: (
      ref: typeof EnvironmentRefSchema.Type
    ) => Effect.Effect<A, ManagementError>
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
