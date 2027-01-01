import * as Query from "effect/ui/Query";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";

import { askForProjects, projectsPage } from "./projects-page.ts";

/** Which of some projects the signed-in user can see now. An answer is old at once. A list never asks with this name, so the question always goes to the server again, also if a list still shows the answer from before. */
export class CheckProjects extends Query.Service<CheckProjects>()(
  "projects/CheckProjects",
  { ...projectsPage, staleTime: 0 }
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForProjects((asked) => CheckProjects.peek(asked))
  );
}
