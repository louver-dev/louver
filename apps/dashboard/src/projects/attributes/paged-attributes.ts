import { queryOf } from "@louver/contracts/list/question";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Option from "effect/Option";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import { SearchAttributes } from "#dashboard/projects/queries/project/search-attributes.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import type { AppRoute } from "#dashboard/routes.ts";

const paged = pagedRows({
  query: SearchAttributes,
  questionOf: ({
    props: { project, route },
  }: {
    readonly props: {
      readonly project: Pick<typeof ProjectSchema.Type, "id">;
      readonly route: ReturnType<typeof AppRoute.Settings>;
    };
  }) =>
    Option.some({
      projectId: project.id,
      query: queryOf(route.search.query),
    }),
});

/** `pagedRows` for the attributes of a project. Its `queries` also follow the `version` of the project, and `refresh` makes the answers to all searches old. */
export const pagedAttributes = {
  ...paged,
  queries: <M>(onChange: () => M) => ({
    ...paged.queries(onChange),
    version: {
      args: ({
        props: { project },
      }: {
        readonly props: {
          readonly project: Pick<typeof ProjectSchema.Type, "id">;
        };
      }) => ({ projectId: project.id }),
      query: WatchVersion,
      restore: false as const,
    },
  }),
  refresh: loadAgain("projects/RefreshAttributes", SearchAttributes),
};
