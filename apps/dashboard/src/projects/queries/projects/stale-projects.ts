import * as Layer from "effect/Layer";

import { staleAccess } from "#dashboard/session/queries/access.ts";

import { CheckProjects } from "./check-projects.ts";
import { FindProjects, projectAnswers } from "./find-projects.ts";
import { GetProject } from "./get-project.ts";

/** Every query for projects. */
export const ProjectQueries = Layer.mergeAll(
  CheckProjects.layer,
  FindProjects.layer,
  GetProject.layer
);

/** What a change of a project, or of the projects that a person can see, makes stale, for the `invalidates` of its command. The access tokens and the assistants name the projects that they are for. */
export const staleProjects = () => [
  ...projectAnswers,
  GetProject,
  ...staleAccess(),
];
