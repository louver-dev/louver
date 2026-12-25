import type { EntityKey } from "@louver/contracts/key";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { Icon } from "@louver/ui/icon";
import type { IconName } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { AppRoute } from "../routes.ts";
import type { WorkspaceRoute } from "../routes.ts";
import type { Translator } from "../texts/i18n.ts";

interface Place {
  readonly href: string;
  readonly icon: IconName;
  readonly isCurrent: boolean;
  readonly label: string;
}

export interface NavigationOptions {
  readonly i18n: Translator;
  /** Draws only the icons on a narrow window. Screen readers still read the names. */
  readonly isRail: boolean;
  /** Owners also manage the users. */
  readonly isOwner: boolean;
  /** Without a project, only the pages of the installation are left. */
  readonly project: typeof ProjectSchema.Type | undefined;
  readonly route: typeof WorkspaceRoute.Type;
}

const projectPlaces = (
  { i18n, route }: NavigationOptions,
  projectKey: EntityKey
) =>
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
      isCurrent: AppRoute.guards.Segments(route),
      label: i18n.text("navigation.segments"),
    },
    {
      href: AppRoute.AuditLog.href({ params: { projectKey } }),
      icon: "log",
      isCurrent: AppRoute.guards.AuditLog(route),
      label: i18n.text("navigation.auditLog"),
    },
    {
      href: AppRoute.Settings.href({ params: { projectKey } }),
      icon: "settings",
      isCurrent: AppRoute.guards.Settings(route),
      label: i18n.text("navigation.settings"),
    }
  );

const accessPlaces = ({ i18n, isOwner, route }: NavigationOptions) => {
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

  return isOwner ? [assistants, users] : [assistants];
};

/** The links to the pages of the project and of the installation. */
export const Navigation = <M>(html: Html.H<M>, options: NavigationOptions) => {
  const { i18n, isRail, project } = options;
  const hiddenOnRail = isRail && "max-wide:sr-only";

  const group = (title: string, places: readonly Place[]) =>
    html.div
      .key(title)
      .class(
        "not-first:mt-5",
        isRail &&
          "max-wide:not-first:mt-3 max-wide:not-first:border-t max-wide:not-first:border-line max-wide:not-first:pt-3"
      )
      .children(
        html.p
          .class("truncate px-3 py-1 text-sm text-soft", hiddenOnRail)
          .children(title),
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

  return html.nav
    .attr("aria-label", i18n.text("navigation.label"))
    .class("min-h-0 grow overflow-y-auto px-3 pt-1 pb-4")
    .children(
      project !== undefined &&
        group(
          i18n.text("navigation.project", { name: project.name }),
          projectPlaces(options, project.key)
        ),
      group(i18n.text("navigation.access"), accessPlaces(options))
    );
};
