import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import type * as Html from "effect/ui/html/Html";

import { JumpSearch } from "../flags/components/jump-search.ts";
import { AssistantsPage } from "../pages/assistants.ts";
import { HomePage } from "../pages/home.ts";
import { NotFoundPage } from "../pages/not-found.ts";
import { ProfilePage } from "../pages/profile.ts";
import { AuditLogPage } from "../pages/projects/audit-log.ts";
import { FlagPage } from "../pages/projects/flag.ts";
import { FlagsPage } from "../pages/projects/flags.ts";
import { SegmentsPage } from "../pages/projects/segments.ts";
import { SettingsPage } from "../pages/projects/settings.ts";
import { UsersPage } from "../pages/users.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";

export interface WorkspacePageOptions {
  readonly project: typeof ProjectSchema.Type | undefined;
  readonly route: typeof WorkspaceRoute.Type;
  readonly user: typeof UserSchema.Type;
}

const PageOf = <M>(html: Html.H<M>, options: WorkspacePageOptions) => {
  const { project, route, user } = options;
  const key = AppRoute.printPath(route);

  const missing = NotFoundPage(html, { key, props: { isInWorkspace: true } });

  if (
    (project === undefined && "projectKey" in route.params) ||
    (!user.owner && AppRoute.guards.Users(route))
  ) {
    return missing;
  }

  return WorkspaceRoute.match(route, {
    Assistants: () => AssistantsPage(html, { key }),
    AuditLog: () => AuditLogPage(html, { key }),
    Flag: () => FlagPage(html, { key }),
    Flags: (flags) =>
      project === undefined
        ? missing
        : FlagsPage(html, { key, props: { project, user, route: flags } }),
    Home: () =>
      HomePage(html, {
        key: project?.key ?? "",
        props: { canCreate: user.owner, firstProjectKey: project?.key },
      }),
    Profile: () => ProfilePage(html, { key, props: { user } }),
    Segments: () => SegmentsPage(html, { key }),
    Settings: () => SettingsPage(html, { key }),
    Users: () => UsersPage(html, { key }),
  });
};

/**
 * The page of a route, and the search that leads to a flag. `project` is the project of the route,
 * or the first one for a route without a project. Without it, the user has no access to the
 * project, or it does not exist.
 */
export const WorkspacePage = <M>(
  html: Html.H<M>,
  options: WorkspacePageOptions
) => {
  const { project, route } = options;

  return [
    project !== undefined &&
      JumpSearch(html, { key: "jump", props: { project, route } }),
    PageOf(html, options),
  ];
};
