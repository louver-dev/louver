import type { ProjectId } from "@louver/contracts/id";
import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Router from "effect/ui/Router";

import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { TabEvent } from "#dashboard/session/tab-events.ts";

/**
 * Opens the start page after the person deleted the project of the page, or gave up their role in
 * it. From there they get to another project or create one.
 */
export class LeaveProject extends Command.Service<LeaveProject>()(
  "projects/LeaveProject",
  { args: {} }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const projects = yield* ListProjects;
      const { push } = yield* Router.Router;

      return () =>
        ListProjects.invalidate().pipe(
          Effect.andThen(Effect.ignore(ListProjects.get({}))),
          Effect.andThen(push(AppRoute.Home())),
          Effect.provideService(ListProjects, projects),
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
