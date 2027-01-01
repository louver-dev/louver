import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Query from "effect/ui/Query";

import { accessOf } from "#dashboard/domain/project-access.ts";
import type { ProjectAccessSchema } from "#dashboard/domain/project-access.ts";
import type { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { WorkspaceRoute } from "#dashboard/routes.ts";

const hasOwnSearch = AppRoute.isAnyOf(["Flags", "Home"]);

/** The key of the project in the address, if the page belongs to one. */
export const projectKeyOf = ({ params }: typeof WorkspaceRoute.Type) =>
  "projectKey" in params ? Option.some(params.projectKey) : Option.none();

/** The project of the page, or for a page without one the project with `lastKey`, or else the first. */
export const projectOf = (
  projects: Query.Success<typeof ListProjects>,
  at: {
    readonly lastKey: Option.Option<EntityKey>;
    readonly route: typeof WorkspaceRoute.Type;
  }
) => {
  const withKey = Option.flatMap((wanted: EntityKey) =>
    Arr.findFirst(projects, ({ key }) => key === wanted)
  );

  const ownKey = projectKeyOf(at.route);

  return Option.isSome(ownKey)
    ? withKey(ownKey).pipe(Option.getOrUndefined)
    : withKey(at.lastKey).pipe(
        Option.orElse(() => Arr.head(projects)),
        Option.getOrUndefined
      );
};

const showsFlags = AppRoute.isAnyOf(["Flag", "Flags"]);

const visitOf = (since: number | undefined) =>
  since === undefined ? "" : `#${since}`;

const isOnItsWay = (
  project: ReturnType<typeof projectOf>,
  { isSeeking }: { readonly isSeeking: boolean }
) => isSeeking && project === undefined;

/** What the workspace may show of a project, and what it has to wait for. While it `isSeeking`, a project that is missing can still be on its way. `searched` and `linked` are missing if it may not search in the project or load a flag of it. */
export const accessTo = (
  project: ReturnType<typeof projectOf>,
  at: {
    readonly access: typeof ProjectAccessSchema.Type;
    readonly isSeeking: boolean;
    readonly route: typeof WorkspaceRoute.Type;
  }
) => {
  const known = accessOf(at.access, project?.id);
  const isOfProject = Option.isSome(projectKeyOf(at.route));
  const isShut = isOfProject && (known.isClosed || isOnItsWay(project, at));

  return {
    isShut,
    isStopped: isShut && known.isStopped,
    linked: known.isClosed ? undefined : project,
    searched: known.isClosed || hasOwnSearch(at.route) ? undefined : project,
    pageVisit: visitOf(isOfProject ? known.since : undefined),
    searchVisit: visitOf(known.since),
    waitsForFlags: project !== undefined && !isShut && showsFlags(at.route),
  };
};

/** Whether the page can stay when the project `goneId` is not there any more. */
export const canShow = (
  projects: Query.Success<typeof ListProjects>,
  route: typeof WorkspaceRoute.Type,
  goneId: ProjectId
) =>
  Option.match(projectKeyOf(route), {
    onNone: () => true,
    onSome: (wanted) =>
      Arr.some(projects, ({ id, key }) => key === wanted && id !== goneId),
  });
