import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import { LinkButton } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import { Page } from "../../components/page.ts";
import { Empty } from "../../components/placeholder/empty.ts";
import type { Translator } from "../../i18n.ts";
import { AppRoute } from "../../routes.ts";
import { CreateFlag } from "./create-flag.ts";

/** The page for a project without a flag. It offers to create the first one. */
export const NoFlags = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly project: typeof ProjectSchema.Type;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { i18n, project, user } = options;

  return Page(html, {
    children: [
      Empty(html, {
        action: [
          CreateFlag(html, {
            props: { projectId: project.id, userId: user.id },
          }),
        ],
        lead: i18n.text("flags.none.lead"),
        title: i18n.text("flags.none.title"),
      }),
    ],
    title: i18n.text("flags.title"),
  });
};

/** The page for a project without an environment. It leads to the settings. */
export const NoEnvironment = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly project: typeof ProjectSchema.Type;
  }
) => {
  const { i18n, project } = options;

  return Page(html, {
    children: [
      Empty(html, {
        action: [
          LinkButton(html, {
            href: AppRoute.Settings.href({
              params: { projectKey: project.key },
            }),
          }).children(i18n.text("flags.noEnvironment.open")),
        ],
        lead: i18n.text("flags.noEnvironment.lead"),
        title: i18n.text("flags.noEnvironment.title"),
      }),
    ],
    title: i18n.text("flags.title"),
  });
};
