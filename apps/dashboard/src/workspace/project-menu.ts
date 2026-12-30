import type { EntityKey } from "@louver/contracts/key";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { Icon } from "@louver/ui/icon";
import { Menu } from "@louver/ui/menu";
import type { MenuItem } from "@louver/ui/menu";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import type * as Html from "effect/ui/html/Html";

import { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

export interface ProjectMenuOptions<M> {
  /** Owners also create projects. */
  readonly canCreate: boolean;
  readonly i18n: Translator;
  readonly isOpen: boolean;
  /** Draws only an icon on a narrow window. */
  readonly isRail: boolean;
  readonly onToggle: (isOpen: boolean) => M;
  readonly project: typeof ProjectSchema.Type;
  readonly projects: readonly (typeof ProjectSchema.Type)[];
}

/** The name of the project as a button. Its menu has a link to each project, to the address that `hrefIn` gives. */
export const ProjectMenu = <M>(
  html: Html.H<M>,
  options: ProjectMenuOptions<M> & {
    readonly hrefIn: (projectKey: EntityKey) => string;
  }
) => {
  const { canCreate, hrefIn, i18n, isRail, project, projects } = options;

  const items: readonly MenuItem<string>[] = Arr.map(
    projects,
    ({ id, key, name }) => ({
      href: hrefIn(key),
      isCurrent: id === project.id,
      label: name,
      value: id,
    })
  );

  const create: MenuItem<string> = {
    href: AppRoute.NewProject.href(),
    icon: "plus",
    label: i18n.text("navigation.newProject"),
    separated: true,
    value: "new",
  };

  return Menu(html, {
    isOpen: options.isOpen,
    items: canCreate ? Arr.append(items, create) : items,
    key: "projects",
    onPick: Fn.constUndefined,
    onToggle: options.onToggle,
    trigger: html.button
      .attrs({
        "aria-label": i18n.text("navigation.project", { name: project.name }),
        title: isRail ? project.name : undefined,
      })
      .class(
        "mb-0.5 flex min-h-8.5 w-full items-center gap-2 rounded-md px-3 text-start font-semibold hover:bg-press aria-expanded:bg-press pointer-coarse:min-h-11",
        isRail && "max-wide:min-h-10 max-wide:justify-center max-wide:px-0"
      )
      .children(
        isRail &&
          html.span.class("wide:hidden").children(Icon(html, "project")),
        html.span
          .class("truncate", isRail && "max-wide:hidden")
          .children(project.name),
        html.span
          .class("ms-auto text-soft", isRail && "max-wide:hidden")
          .children(Icon(html, "sort"))
      ),
  });
};
