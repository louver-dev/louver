import * as Layer from "effect/Layer";

import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";

import { FindProjects } from "./find-projects.ts";
import { GetProject } from "./get-project.ts";

/** Every query for projects. */
export const ProjectQueries = Layer.mergeAll(
  FindProjects.layer,
  GetProject.layer,
  ListProjects.layer
);

/** What a change of a project, or of the projects that a person can see, makes stale, for the `invalidates` of its command. */
export const staleProjects = () => [FindProjects, GetProject, ListProjects];
