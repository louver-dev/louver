import type { ProjectSchema } from "@louver/contracts/project/project";
import { LinkButton } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import { Page } from "#dashboard/components/page.ts";
import { Empty } from "#dashboard/components/placeholder/empty.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The page for a project without an environment. It leads to the settings. `lead` says what needs one, and `title` is the one of the page. Without them, it is a page with flags. */
export const NoEnvironment = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly lead?: string;
    readonly project: typeof ProjectSchema.Type;
    readonly title?: string;
  }
) => {
  const { i18n, project } = options;

  const {
    lead = i18n.text("flags.noEnvironment.lead"),
    title = i18n.text("flags.title"),
  } = options;

  return Page(html, {
    children: [
      Empty(html, {
        lead,
        action: [
          LinkButton(html, {
            href: AppRoute.Settings.href({
              params: { projectKey: project.key },
            }),
          }).children(i18n.text("flags.noEnvironment.open")),
        ],
        title: i18n.text("flags.noEnvironment.title"),
      }),
    ],
    title,
  });
};
