import * as Option from "effect/Option";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import {
  RefreshProjects,
  projectAnswers,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { GetProject } from "#dashboard/projects/queries/projects/get-project.ts";

const LoadSingle = loadAgain("workspace/LoadSingle", GetProject);

const LoadProjects = loadAgain(
  "workspace/LoadProjects",
  ...projectAnswers,
  GetProject
);

/** Asks again for each answer that got lost: the one about the `first` projects, and the one about a `single` project. */
export const loadLost = (lost: {
  readonly first: boolean;
  readonly single: boolean;
}) => {
  if (lost.single) {
    return Option.some(lost.first ? LoadProjects.make() : LoadSingle.make());
  }

  return lost.first ? Option.some(RefreshProjects.make()) : Option.none();
};
