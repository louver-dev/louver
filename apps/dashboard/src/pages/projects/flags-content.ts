import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { OtherUserSchema } from "@louver/contracts/user/listed-user";
import type { UserSchema } from "@louver/contracts/user/user";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { guardedPage } from "../../components/page-state/guarded-page.ts";
import type { GuardOptions } from "../../components/page-state/guarded-page.ts";
import { FlagList } from "../../flags/components/flag-list.ts";
import { NoEnvironment } from "../../flags/components/no-environment.ts";
import { searchInEnvironment } from "../../flags/history/linked-revision.ts";
import { InEnvironment } from "../../projects/components/in-environment.ts";
import { AppRoute } from "../../routes.ts";
import type { Translator } from "../../texts/i18n.ts";
import { LateFlagAt } from "./flag.ts";

/** The addresses of the list and of one flag. */
export const FlagsRoute = AppRoute.subset(["Flags", "Flag"]);

const hrefIn = (route: typeof FlagsRoute.Type, env: EntityKey) =>
  FlagsRoute.match(route, {
    Flag: ({ params, search }) =>
      AppRoute.Flag.href({ params, search: searchInEnvironment(search, env) }),
    Flags: ({ params, search }) =>
      AppRoute.Flags.href({ params, search: { ...search, env } }),
  });

/** What stands in `FlagsPage` when its data is there. */
export const FlagsContent = <M, R>(
  html: Html.H<M>,
  options: {
    readonly create: View.Children<M, R>;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    /** Nothing until the flags are there, for a page that the person comes back to. */
    readonly flags: readonly (typeof FlagOverviewSchema.Type)[] | undefined;
    readonly guard: GuardOptions<M>;
    readonly i18n: Translator;
    readonly isLost: boolean;
    readonly now: Date;
    readonly people: readonly (typeof OtherUserSchema.Type)[];
    readonly project: typeof ProjectSchema.Type;
    readonly route: typeof FlagsRoute.Type;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { environments, flags, guard, i18n, now, people, route } = options;

  return InEnvironment(html, {
    environments,
    env: route.search.env,
    hrefOf: (env) => hrefIn(route, env),
    none: () =>
      NoEnvironment(html, {
        i18n,
        lead: i18n.text("flags.noEnvironment.lead"),
        project: options.project,
        title: i18n.text("flags.title"),
      }),
    page: (environment) => {
      const shared = { environment, environments, now, people };

      return html.div.children(
        FlagsRoute.match(route, {
          Flag: (one) =>
            guardedPage(
              html,
              LateFlagAt(html, {
                props: { ...shared, route: one, user: options.user },
              }),
              guard
            ),
          Flags: (list) =>
            guardedPage(
              html,
              FlagList(html, {
                props: { ...shared, flags, route: list },
                slots: { create: html.div.children(options.create) },
              }),
              guard
            ),
        }),
        ConnectionNotice(html, { i18n, isLost: options.isLost })
      );
    },
  });
};
