import * as Query from "effect/ui/Query";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";

import { CheckProjects } from "./check-projects.ts";
import { askForProjects, projectsPage } from "./projects-page.ts";

/** The first `rows` of the projects that the signed-in user can see and that fit a search. */
export class FindProjects extends Query.Service<FindProjects>()(
  "projects/FindProjects",
  projectsPage
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForProjects((asked) => FindProjects.peek(asked))
  );
}

/** Every query for the projects that the user can see. Make them old together: a form is sent by the answer of one, while the list in it shows the answer of the other. */
export const projectAnswers = [CheckProjects, FindProjects] as const;

/** Asks for every answer about the projects again. */
export const RefreshProjects = loadAgain(
  "projects/RefreshProjects",
  ...projectAnswers
);

/** What every page asks for. All pages share the answer, and most installations have no more projects. */
export const firstProjects = { question: { query: "" }, rows: 10 };

/** Whether an answer without a search has all projects that the user can see. */
export const hasAllProjects = ({
  rows,
  total,
}: Pick<Query.Success<typeof FindProjects>, "rows" | "total">) =>
  rows.length >= total;
