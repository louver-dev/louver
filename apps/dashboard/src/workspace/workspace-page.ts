import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import type * as Html from "effect/ui/html/Html";

import { HomePage } from "../pages/home.ts";
import { NotFoundPage } from "../pages/not-found.ts";
import { ProfilePage } from "../pages/profile.ts";
import { AuditLogPage } from "../pages/projects/audit-log.ts";
import { SegmentsPage } from "../pages/projects/segments.ts";
import { SettingsPage } from "../pages/projects/settings.ts";
import { UsersPage } from "../pages/users.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { LateAssistantsPage, LateFlagsPage } from "./late-pages.ts";

export interface WorkspacePageOptions<M> {
  readonly onLoaded: M;
  readonly onSignOut: M;
  readonly project: typeof ProjectSchema.Type | undefined;
  readonly route: typeof WorkspaceRoute.Type;
  readonly user: typeof UserSchema.Type;
}

/**
 * The page of a route. `project` is the project of the route, or the first one for a route without
 * a project. Without it, the user has no access to the project, or it does not exist. A page with
 * flags sends `onLoaded` when it has something to show, and the profile sends `onSignOut`.
 */
export const WorkspacePage = <M>(
  html: Html.H<M>,
  options: WorkspacePageOptions<M>
) => {
  const { onLoaded, onSignOut, project, route, user } = options;
  const key = AppRoute.printPath(route);

  const missing = NotFoundPage(html, { key, props: { size: "page" } });

  if (
    (project === undefined && "projectKey" in route.params) ||
    (!user.owner && AppRoute.guards.Users(route))
  ) {
    return missing;
  }

  const flags = (
    at: ReturnType<typeof AppRoute.Flag | typeof AppRoute.Flags>
  ) =>
    project === undefined
      ? missing
      : LateFlagsPage(html, {
          key,
          onEmit: { Loaded: () => onLoaded },
          props: { project, user, route: at },
        });

  return WorkspaceRoute.match(route, {
    Assistants: () => LateAssistantsPage(html, { key }),
    AuditLog: () => AuditLogPage(html, { key }),
    Flag: flags,
    Flags: flags,
    Home: () =>
      HomePage(html, {
        key: project?.key ?? "",
        props: { canCreate: user.owner, firstProjectKey: project?.key },
      }),
    Profile: () =>
      ProfilePage(html, {
        key,
        onEmit: { PressedSignOut: () => onSignOut },
        props: { user },
      }),
    Segments: () => SegmentsPage(html, { key }),
    Settings: () => SettingsPage(html, { key }),
    Users: () => UsersPage(html, { key }),
  });
};
