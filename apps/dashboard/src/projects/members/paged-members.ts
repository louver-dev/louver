import { queryOf } from "@louver/contracts/list/question";
import type { SearchQuestionSchema } from "@louver/contracts/list/question";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Option from "effect/Option";

import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import { ListMembers } from "#dashboard/projects/queries/project/list-members.ts";
import type { AppRoute } from "#dashboard/routes.ts";

/** `pagedRows` for the people who can open a project. */
export const pagedMembers = pagedRows({
  query: ListMembers,
  questionOf: ({
    props: { project, route },
    reads: { i18n },
  }: {
    readonly props: {
      readonly project: Pick<typeof ProjectSchema.Type, "id">;
      readonly route: ReturnType<typeof AppRoute.Settings>;
    };
    readonly reads: {
      readonly i18n: Pick<typeof SearchQuestionSchema.Type, "language">;
    };
  }) =>
    Option.some({
      language: i18n.language,
      projectId: project.id,
      query: queryOf(route.search.query),
    }),
});
