import {
  ProjectsPageSchema,
  ProjectsQuestionSchema,
} from "@louver/contracts/list/projects/answer";
import { ManagementRpcs } from "@louver/rpc/management";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

/** What a query for the first rows of the projects needs, besides its name, and what makes its fetcher. */
export const projectsPage = pagedQuery({
  answer: ProjectsPageSchema,
  client: LouverClient,
  group: ManagementRpcs,
  question: ProjectsQuestionSchema,
  tag: "projects.page",
});
