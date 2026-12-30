import type { ProjectSchema } from "@louver/contracts/project/project";
import type * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";

import { guardedPage } from "../../components/page-state/guarded-page.ts";
import type { GuardOptions } from "../../components/page-state/guarded-page.ts";
import { NoEnvironment } from "../../flags/components/no-environment.ts";
import { FlagAt } from "../../flags/flag-view/flag-at.ts";
import { searchInEnvironment } from "../../flags/history/linked-revision.ts";
import { InEnvironment } from "../../projects/components/in-environment.ts";
import { AppRoute } from "../../routes.ts";
import type { Translator } from "../../texts/i18n.ts";

/** What stands in `FlagPage` when its data is there. */
export const FlagContent = <M>(
  html: Html.H<M>,
  options: Omit<Component.Props<typeof FlagAt>, "environment"> & {
    readonly guard: GuardOptions<M>;
    readonly i18n: Translator;
    readonly project: typeof ProjectSchema.Type;
  }
) => {
  const { environments, guard, i18n, now, people, project, route, user } =
    options;

  const { params, search } = route;

  return InEnvironment(html, {
    environments,
    env: search.env,
    hrefOf: (env) =>
      AppRoute.Flag.href({ params, search: searchInEnvironment(search, env) }),
    none: () =>
      NoEnvironment(html, {
        i18n,
        project,
        lead: i18n.text("flags.noEnvironment.lead"),
        title: i18n.text("flags.title"),
      }),
    page: (environment) =>
      guardedPage(
        html,
        FlagAt(html, {
          props: { environment, environments, now, people, route, user },
        }),
        guard
      ),
  });
};
