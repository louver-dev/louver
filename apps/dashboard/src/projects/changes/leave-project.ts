import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";

import { ListAccess } from "#dashboard/projects/queries/project/list-access.ts";
import {
  FindProjects,
  firstProjects,
  projectAnswers,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { TabEvent } from "#dashboard/session/tab-events.ts";

const isPageOf = (url: string, projectKey: EntityKey) =>
  AppRoute.parse(url).pipe(
    Option.exists(
      ({ params }) => "projectKey" in params && params.projectKey === projectKey
    )
  );

/**
 * Opens the start page after the person deleted the project of the page, or gave up their role in
 * it. From there they get to another project or create one. If they left the pages of `projectKey`
 * meanwhile, they stay where they are.
 */
export class LeaveProject extends Command.Service<LeaveProject>()(
  "projects/LeaveProject",
  { args: { projectKey: EntityKeySchema } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const projects = yield* FindProjects;
      const { location, push } = yield* Router.Router;

      const goHome = push(AppRoute.Home());

      return ({ projectKey }) =>
        Query.invalidate(...projectAnswers).pipe(
          Effect.andThen(Effect.ignore(FindProjects.get(firstProjects))),
          Effect.andThen(
            Effect.suspend(() =>
              isPageOf(location().url, projectKey) ? goHome : Effect.void
            )
          ),
          Effect.andThen(Query.invalidate(ListAccess)),
          Effect.provideService(FindProjects, projects),
          Effect.uninterruptible
        );
    })
  );
}

/**
 * What the tab hears after a request to delete a project or to leave it. Without `isConfirmed`, the
 * server only said that the person cannot see the project, so it can still exist, and its drafts stay.
 */
export const leftProject = (
  { projectId: id }: { readonly projectId: ProjectId },
  { isConfirmed }: { readonly isConfirmed: boolean }
) =>
  isConfirmed ? TabEvent.LeftProject({ id }) : TabEvent.HiddenProject({ id });
