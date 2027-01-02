import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { HomePage } from "#dashboard/pages/home.ts";
import { NotFoundPage } from "#dashboard/pages/not-found.ts";
import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";

import { Late } from "./late-pages.ts";

const isForOwners = AppRoute.isAnyOf([
  "DeleteKey",
  "InstallationLog",
  "Mails",
  "NewProject",
  "Users",
]);

export interface WorkspacePageOptions<M> {
  readonly onLoaded: M;
  readonly onSignOut: M;
  readonly project: typeof ProjectSchema.Type | undefined;
  /** The first projects that the person can see. */
  readonly projects: { readonly rows: readonly (typeof ProjectSchema.Type)[] };
  readonly route: typeof WorkspaceRoute.Type;
  readonly user: typeof UserSchema.Type;
}

/**
 * The page of a route. `project` is the project of the route, or the last one that the person saw for a
 * route without a project. Without it, the user has no access to the project, or it does not exist. A page with
 * flags sends `onLoaded` when it has something to show, and the profile sends `onSignOut`.
 */
export const WorkspacePage = <M>(
  html: Html.H<M>,
  options: WorkspacePageOptions<M>
) => {
  const { onLoaded, onSignOut, project, projects, route, user } = options;
  const key = AppRoute.printPath(route);

  const missing = NotFoundPage(html, { key, props: { size: "page" } });

  if (
    (project === undefined && "projectKey" in route.params) ||
    (!user.owner && isForOwners(route))
  ) {
    return missing;
  }

  const isFirst = Arr.isReadonlyArrayEmpty(projects.rows);

  const newProject = () =>
    Late.NewProjectPage(html, { key, props: { isFirst } });

  if (isFirst && user.owner && AppRoute.guards.Home(route)) {
    return newProject();
  }

  const auditLog = (
    at: ReturnType<typeof AppRoute.AuditLog | typeof AppRoute.InstallationLog>
  ) =>
    Late.AuditLogPage(html, {
      key: "audit-log",
      props: { project, user, route: at },
    });

  return WorkspaceRoute.match(route, {
    Assistants: (at) =>
      Late.AssistantsPage(html, { key, props: { user, route: at } }),
    AuditLog: auditLog,
    Flag: (at) =>
      project === undefined
        ? missing
        : Late.FlagPage(html, {
            key,
            onEmit: { LoadedItem: () => onLoaded },
            props: { project, user, route: at },
          }),
    Flags: (at) =>
      project === undefined
        ? missing
        : Late.FlagsPage(html, {
            key,
            onEmit: { LoadedList: () => onLoaded },
            props: { project, user, route: at },
          }),
    Home: () =>
      HomePage(html, {
        key: project?.key ?? "",
        props: { projectKey: project?.key },
      }),
    InstallationLog: auditLog,
    NewProject: newProject,
    Profile: () =>
      Late.ProfilePage(html, {
        key,
        onEmit: { PressedSignOut: () => onSignOut },
        props: { user },
      }),
    DeleteKey: (at) =>
      Late.DeleteKeyPage(html, { key, props: { user, route: at } }),
    Mails: (at) => Late.MailsPage(html, { key, props: { user, route: at } }),
    Segment: (at) =>
      project === undefined
        ? missing
        : Late.SegmentPage(html, { key, props: { project, user, route: at } }),
    Segments: (at) =>
      project === undefined
        ? missing
        : Late.SegmentsPage(html, { key, props: { project, user, route: at } }),
    Settings: (at) =>
      project === undefined
        ? missing
        : Late.SettingsPage(html, {
            key,
            props: { project, user, route: at },
          }),
    Users: (at) => Late.UsersPage(html, { key, props: { user, route: at } }),
  });
};
