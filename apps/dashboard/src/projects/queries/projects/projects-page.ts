import {
  ProjectsPageSchema,
  ProjectsQuestionSchema,
} from "@louver/contracts/list/projects/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import type * as Effect from "effect/Effect";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged/answer.ts";

const { error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "projects.page",
});

/** What a query for the first rows of the projects needs, besides its name. */
export const projectsPage = pagedQuery({
  error,
  answer: ProjectsPageSchema,
  question: ProjectsQuestionSchema,
});

/** The fetcher of a query for the first rows of the projects. `held` reads what the page has already. */
export const askForProjects = <E>(
  held: (
    asked: typeof projectsPage.args.Type
  ) => Effect.Effect<
    AsyncResult.AsyncResult<typeof projectsPage.success.Type, E>,
    never,
    Query.Cache
  >
) => askForRows(held, (client, request) => client["projects.page"](request));
