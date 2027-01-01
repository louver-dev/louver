import type { EntityKey } from "@louver/contracts/key";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { Icon } from "@louver/ui/icon";
import type { IconName } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { AppRoute } from "#dashboard/routes.ts";
import type { WorkspaceRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { ProjectMenu } from "./project-menu.ts";
import type { ProjectMenuOptions } from "./project-menu.ts";

interface Place {
  readonly href: string;
  readonly icon: IconName;
  readonly isCurrent: boolean;
  readonly label: string;
}

export interface NavigationOptions<M> {
  readonly i18n: Translator;
  /** Owners also manage the users and create projects. */
  readonly isOwner: boolean;
  readonly isProjectsOpen: boolean;
  /** Draws only the icons on a narrow window. Screen readers still read the names. */
  readonly isRail: boolean;
  readonly onToggleProjects: ProjectMenuOptions<M>["onToggle"];
  /** Without a project, only the pages of the installation are left, for owners also its audit log. */
  readonly project: typeof ProjectSchema.Type | undefined;
  /** All projects of the user, for the menu that changes between them. */
  readonly projects: readonly (typeof ProjectSchema.Type)[];
  readonly route: typeof WorkspaceRoute.Type;
}

type PlacesOptions = Pick<
  NavigationOptions<unknown>,
  "i18n" | "isOwner" | "project" | "route"
>;

const isLog = AppRoute.isAnyOf(["AuditLog", "InstallationLog"]);

const projectPlaces = ({ i18n, route }: PlacesOptions, projectKey: EntityKey) =>
  Arr.make<[Place, ...Place[]]>(
    {
      href: AppRoute.Flags.href({ params: { projectKey } }),
      icon: "flag",
      isCurrent: AppRoute.isAnyOf(["Flags", "Flag"])(route),
      label: i18n.text("navigation.flags"),
    },
    {
      href: AppRoute.Segments.href({ params: { projectKey } }),
      icon: "segment",
      isCurrent: AppRoute.isAnyOf(["Segments", "Segment"])(route),
      label: i18n.text("navigation.segments"),
    },
    {
      href: AppRoute.AuditLog.href({ params: { projectKey } }),
      icon: "log",
      isCurrent: isLog(route),
      label: i18n.text("navigation.auditLog"),
    },
    {
      href: AppRoute.Settings.href({ params: { projectKey } }),
      icon: "settings",
      isCurrent: AppRoute.guards.Settings(route),
      label: i18n.text("navigation.settings"),
    }
  );

const accessPlaces = ({ i18n, isOwner, project, route }: PlacesOptions) => {
  const assistants: Place = {
    href: AppRoute.Assistants.href(),
    icon: "assistant",
    isCurrent: AppRoute.guards.Assistants(route),
    label: i18n.text("navigation.assistants"),
  };

  const users: Place = {
    href: AppRoute.Users.href(),
    icon: "users",
    isCurrent: AppRoute.guards.Users(route),
    label: i18n.text("navigation.users"),
  };

  const mails: Place = {
    href: AppRoute.Mails.href(),
    icon: "mail",
    isCurrent: AppRoute.guards.Mails(route),
    label: i18n.text("navigation.mails"),
  };

  const auditLog: Place = {
    href: AppRoute.InstallationLog.href(),
    icon: "log",
    isCurrent: isLog(route),
    label: i18n.text("navigation.auditLog"),
  };

  return [
    assistants,
    ...(isOwner ? [users, mails] : []),
    ...(isOwner && project === undefined ? [auditLog] : []),
  ];
};

const hrefIn = (options: PlacesOptions, projectKey: EntityKey) => {
  const places = projectPlaces(options, projectKey);

  return Arr.findFirst(places, ({ isCurrent }) => isCurrent).pipe(
    Option.getOrElse(() => Arr.headNonEmpty(places))
  ).href;
};

/**
 * The links to the pages of the project and of the installation. The name of the project is a menu
 * that leads to the same area of another project, or to its flags from a page without a project.
 */
export const Navigation = <M>(
  html: Html.H<M>,
  options: NavigationOptions<M>
) => {
  const { i18n, isOwner, isRail, project, projects } = options;
  const hiddenOnRail = isRail && "max-wide:sr-only";

  const caption = (title: string) =>
    html.p
      .class("truncate px-3 py-1 text-sm text-soft", hiddenOnRail)
      .children(title);

  const group = <C extends View.Content<M>>(
    title: string,
    places: readonly Place[],
    heading: C
  ) =>
    html.div
      .key(title)
      .class(
        "not-first:mt-5",
        isRail &&
          "max-wide:not-first:mt-3 max-wide:not-first:border-t max-wide:not-first:border-line max-wide:not-first:pt-3"
      )
      .children(
        heading,
        html.ul
          .attr("aria-label", title)
          .class("grid gap-0.5")
          .children(
            Arr.map(places, ({ href, icon, isCurrent, label }) =>
              html.li.key(href).children(
                html.a
                  .attrs({
                    "aria-current": isCurrent ? "page" : undefined,
                    title: isRail ? label : undefined,
                    href,
                  })
                  .class(
                    "flex min-h-8.5 items-center gap-2.5 rounded-md px-3 font-medium text-soft no-underline hover:bg-press hover:text-ink aria-[current]:bg-press aria-[current]:font-semibold aria-[current]:text-ink pointer-coarse:min-h-11",
                    isRail &&
                      "max-wide:min-h-10 max-wide:justify-center max-wide:px-0"
                  )
                  .children(
                    Icon(html, icon),
                    html.span.class(hiddenOnRail).children(label)
                  )
              )
            )
          )
      );

  const projectGroup = (current: typeof ProjectSchema.Type) => {
    const title = i18n.text("navigation.project", { name: current.name });

    return group(
      title,
      projectPlaces(options, current.key),
      isOwner || projects.length > 1
        ? ProjectMenu(html, {
            canCreate: isOwner,
            hrefIn: (projectKey) => hrefIn(options, projectKey),
            isOpen: options.isProjectsOpen,
            onToggle: options.onToggleProjects,
            project: current,
            i18n,
            isRail,
            projects,
          })
        : caption(title)
    );
  };

  const access = i18n.text("navigation.access");

  return html.nav
    .attr("aria-label", i18n.text("navigation.label"))
    .class("min-h-0 grow overflow-y-auto px-3 pt-1 pb-4")
    .children(
      project !== undefined && projectGroup(project),
      group(access, accessPlaces(options), caption(access))
    );
};
