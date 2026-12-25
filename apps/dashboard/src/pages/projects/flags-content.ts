import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { guardedPage } from "../../components/page-state/guarded-page.ts";
import type { GuardOptions } from "../../components/page-state/guarded-page.ts";
import { FlagList } from "../../flags/components/flag-list.ts";
import { NoEnvironment } from "../../flags/components/no-environment.ts";
import { MissingEnvironment } from "../../projects/components/missing-environment.ts";
import { environmentAt } from "../../projects/environment-at.ts";
import { AppRoute } from "../../routes.ts";
import type { Translator } from "../../texts/i18n.ts";
import { LateFlagAt } from "./flag.ts";

const FlagsRoute = AppRoute.subset(["Flags", "Flag"]);

const hrefIn = (route: typeof FlagsRoute.Type, env: EntityKey) =>
  FlagsRoute.match(route, {
    Flag: ({ params, search }) =>
      AppRoute.Flag.href({ params, search: { ...search, env } }),
    Flags: ({ params, search }) =>
      AppRoute.Flags.href({ params, search: { ...search, env } }),
  });

/** What stands in `FlagsPage` when its data is there. */
export const FlagsContent = <M, R>(
  html: Html.H<M>,
  options: {
    readonly create: View.Children<M, R>;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly flags: readonly (typeof FlagOverviewSchema.Type)[];
    readonly guard: GuardOptions<M>;
    readonly i18n: Translator;
    readonly isLost: boolean;
    readonly now: Date;
    readonly people: readonly (typeof UserSchema.Type)[];
    readonly project: typeof ProjectSchema.Type;
    readonly route: typeof FlagsRoute.Type;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { environments, flags, guard, i18n, now, people, route } = options;

  if (!Arr.isReadonlyArrayNonEmpty(environments)) {
    return NoEnvironment(html, { i18n, project: options.project });
  }

  const { env } = route.search;
  const environment = environmentAt(environments, env);

  if (Option.isNone(environment)) {
    const { key, name } = Arr.headNonEmpty(environments);

    return MissingEnvironment(html, {
      props: {
        environmentKey: env ?? key,
        href: hrefIn(route, key),
        otherName: name,
      },
    });
  }

  const shared = {
    environments,
    flags,
    now,
    people,
    environment: environment.value,
  };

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
            props: { ...shared, route: list },
            slots: { create: html.div.children(options.create) },
          }),
          guard
        ),
    }),
    ConnectionNotice(html, { i18n, isLost: options.isLost })
  );
};
