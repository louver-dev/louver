import { queryOf } from "@louver/contracts/list/question";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Option from "effect/Option";

import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import { ListSdkKeys } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import type { AppRoute } from "#dashboard/routes.ts";

/** `pagedRows` for the SDK keys of an environment. */
export const pagedSdkKeys = pagedRows({
  query: ListSdkKeys,
  questionOf: ({
    props: { environment, route },
  }: {
    readonly props: {
      readonly environment: Pick<
        typeof EnvironmentSchema.Type,
        "id" | "projectId"
      >;
      readonly route: ReturnType<typeof AppRoute.Settings>;
    };
  }) =>
    Option.some({
      environmentId: environment.id,
      projectId: environment.projectId,
      query: queryOf(route.search.query),
    }),
});
