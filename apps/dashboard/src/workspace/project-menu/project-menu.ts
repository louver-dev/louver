import type { EntityKey } from "@louver/contracts/key";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { KeepFocus } from "@louver/ui/keep-focus";
import { Menu } from "@louver/ui/menu";
import type { MenuItem } from "@louver/ui/menu";
import { TitleButton } from "@louver/ui/title-button";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";

import { hasAllProjects } from "#dashboard/projects/queries/projects/find-projects.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { WorkspaceRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import { Late } from "#dashboard/workspace/page/late-pages.ts";

export interface ProjectMenuOptions<M> {
  /** Owners also create projects. */
  readonly canCreate: boolean;
  readonly i18n: Translator;
  readonly isOpen: boolean;
  /** Draws only an icon on a narrow window. */
  readonly isRail: boolean;
  readonly onPick: (project: typeof ProjectSchema.Type) => M;
  readonly onToggle: (isOpen: boolean) => M;
  readonly project: typeof ProjectSchema.Type;
  /** The first projects of the person, and how many there are. */
  readonly projects: {
    readonly rows: readonly (typeof ProjectSchema.Type)[];
    readonly total: number;
  };
  readonly route: typeof WorkspaceRoute.Type;
}

const isLog = AppRoute.isAnyOf(["AuditLog", "InstallationLog"]);
const isSegments = AppRoute.isAnyOf(["Segment", "Segments"]);

/** The page of the project `projectKey` for the same area as the `route`. From a page without a project, these are the flags. */
export const sameArea = (
  route: typeof WorkspaceRoute.Type,
  projectKey: EntityKey
) => {
  const params = { projectKey };

  if (isSegments(route)) {
    return AppRoute.Segments({ params });
  }

  if (isLog(route)) {
    return AppRoute.AuditLog({ params });
  }

  return AppRoute.guards.Settings(route)
    ? AppRoute.Settings({ params })
    : AppRoute.Flags({ params });
};

const newProject = (i18n: Translator) => ({
  href: AppRoute.NewProject.href(),
  label: i18n.text("navigation.newProject"),
});

const NameButton = <M>(
  html: Html.H<M>,
  { i18n, isRail, project: { name } }: ProjectMenuOptions<M>
) =>
  TitleButton(html, {
    isRail,
    element: html.button.attr(
      "aria-label",
      i18n.text("navigation.project", { name })
    ),
    icon: "project",
    label: name,
  });

const ShortMenu = <M>(html: Html.H<M>, options: ProjectMenuOptions<M>) => {
  const { canCreate, i18n, project, projects, route } = options;

  const items: readonly MenuItem<string>[] = Arr.map(
    projects.rows,
    ({ id, key, name }) => ({
      href: AppRoute.print(sameArea(route, key)),
      isCurrent: id === project.id,
      label: name,
      value: id,
    })
  );

  const create: MenuItem<string> = {
    ...newProject(i18n),
    icon: "plus",
    separated: true,
    value: "new",
  };

  return Menu(html, {
    isOpen: options.isOpen,
    items: canCreate ? Arr.append(items, create) : items,
    key: "projects",
    onPick: Fn.constUndefined,
    onToggle: options.onToggle,
    trigger: NameButton(html, options),
  });
};

const LongList = <M>(html: Html.H<M>, options: ProjectMenuOptions<M>) => {
  const { canCreate, i18n, isRail, project, projects, route } = options;

  return Late.ProjectPicker(html, {
    fallback: (code) =>
      AsyncResult.isFailure(code)
        ? ShortMenu(html, options)
        : NameButton(html, options),
    key: "all-projects",
    onEmit: { Picked: ({ project: picked }) => options.onPick(picked) },
    props: {
      project,
      isAbove: !Arr.some(projects.rows, ({ id }) => id === project.id),
      label: i18n.text("navigation.chosenProject"),
      look: {
        create: canCreate ? newProject(i18n) : undefined,
        title: { icon: "project", isRail },
      },
      page: AppRoute.print(route),
    },
  });
};

/**
 * The name of the project as a button that leads to the same area of another project. A few projects
 * are a menu with links. If there are more than the page knows, it is a list with a search, and the
 * person picks one with `onPick`. If the code of that list does not load, the menu has only the projects
 * that the page knows.
 */
export const ProjectMenu = <M>(
  html: Html.H<M>,
  options: ProjectMenuOptions<M>
) =>
  html.div
    .onMount(KeepFocus({ next: "button" }))
    .children(
      hasAllProjects(options.projects)
        ? ShortMenu(html, options)
        : LongList(html, options)
    );
