import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Option from "effect/Option";

import { accessOf } from "#dashboard/domain/project-access.ts";
import type { ProjectAccessSchema } from "#dashboard/domain/project-access.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { WorkspaceRoute } from "#dashboard/routes.ts";

const hasOwnSearch = AppRoute.isAnyOf(["Flags", "Home"]);

/** The key of the project in the address, if the page belongs to one. */
export const projectKeyOf = ({ params }: typeof WorkspaceRoute.Type) =>
  "projectKey" in params ? Option.some(params.projectKey) : Option.none();

/** Whether the page shows nothing without a project. The start page has the last one, or else the first. */
export const needsProject = (route: typeof WorkspaceRoute.Type) =>
  AppRoute.guards.Home(route) || Option.isSome(projectKeyOf(route));

const showsFlags = AppRoute.isAnyOf(["Flag", "Flags"]);

const visitOf = (since: number | undefined) =>
  since === undefined ? "" : `#${since}`;

/** The project of a page. */
export interface Found {
  /** Nothing that is still on its way can change which project it is. */
  readonly isSettled: boolean;
  readonly project: typeof ProjectSchema.Type | undefined;
}

const flagsLoad = (
  project: Found["project"],
  route: typeof WorkspaceRoute.Type
) => project !== undefined && showsFlags(route);

/** What the workspace may show of a project, and what it has to wait for. Until the project `isSettled`, it can still be on its way. `searched` and `linked` are missing if it may not search in the project or load a flag of it. */
export const accessTo = (
  { isSettled, project }: Found,
  at: {
    readonly access: typeof ProjectAccessSchema.Type;
    readonly route: typeof WorkspaceRoute.Type;
  }
) => {
  const known = accessOf(at.access, project?.id);
  const isOnItsWay = !isSettled && project === undefined;
  const isForProject = needsProject(at.route);
  const isShut = isForProject && (known.isClosed || isOnItsWay);

  return {
    isShut,
    isStopped: isShut && known.isStopped,
    linked: known.isClosed ? undefined : project,
    searched: known.isClosed || hasOwnSearch(at.route) ? undefined : project,
    pageVisit: visitOf(isForProject ? known.since : undefined),
    searchVisit: visitOf(known.since),
    waitsForFlags: !isShut && flagsLoad(project, at.route),
  };
};
