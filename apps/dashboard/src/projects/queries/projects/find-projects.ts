import {
  ProjectsPageSchema,
  ProjectsQuestionSchema,
} from "@louver/contracts/list/projects/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged/answer.ts";

const { error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "projects.page",
});

const definition = pagedQuery({
  error,
  answer: ProjectsPageSchema,
  question: ProjectsQuestionSchema,
});

/** The first `rows` of the projects that the signed-in user can see and that fit a search. */
export class FindProjects extends Query.Service<FindProjects>()(
  "projects/FindProjects",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForRows(
      (asked) => FindProjects.peek(asked),
      (client, request) => client["projects.page"](request)
    )
  );
}

/** What every page asks for. All pages share the answer, and most installations have no more projects. */
export const firstProjects = { question: { query: "" }, rows: 10 };

/** Whether an answer without a search has all projects that the user can see. */
export const hasAllProjects = ({
  rows,
  total,
}: Pick<Query.Success<typeof FindProjects>, "rows" | "total">) =>
  rows.length >= total;
