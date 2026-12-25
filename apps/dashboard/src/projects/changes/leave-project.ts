import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Router from "effect/ui/Router";

import { AppRoute } from "../../routes.ts";
import { ListProjects } from "../queries/list-projects.ts";

/**
 * Opens the start page after the person lost the project of this page, because it is deleted or
 * they are not a member any more. From there they get to another project or create one.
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
