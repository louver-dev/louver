import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import { Button, LinkButton } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import { SwitchLinks } from "@louver/ui/switch-links";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { Page } from "../../components/page.ts";
import { Empty } from "../../components/placeholder/empty.ts";
import { listFlags } from "../../domain/flag-list.ts";
import { regrouped, sortedBy } from "../../domain/list-search.ts";
import type { ListSearch } from "../../domain/list-search.ts";
import type { Flags } from "../../domain/live-flags.ts";
import type { Translator } from "../../i18n.ts";
import { nameOf } from "../../projects/name-of.ts";
import { AppRoute } from "../../routes.ts";
import { CreateFlag } from "./create-flag.ts";
import { FlagTable } from "./flag-table.ts";

export interface FlagListOptions<M> {
  /** The environments of the project, the default one first. */
  readonly environments: readonly (typeof EnvironmentSchema.Type)[];
  readonly flags: Flags;
  readonly i18n: Translator;
  /** The connection is lost, so the flags may be out of date. */
  readonly isLost: boolean;
  readonly now: Date;
  readonly onArrange: (search: ListSearch) => M;
  readonly people: readonly (typeof UserSchema.Type)[];
  readonly project: typeof ProjectSchema.Type;
  readonly route: ReturnType<typeof AppRoute.Flags>;
  readonly user: typeof UserSchema.Type;
}

const InEnvironment = <M>(
  html: Html.H<M>,
  options: FlagListOptions<M> & {
    readonly environment: typeof EnvironmentSchema.Type;
  }
) => {
  const { environment, flags, i18n, now, onArrange, project, route, user } =
    options;

  const { params, search } = route;
  const personOf = nameOf(options.people, i18n);

  const list = listFlags({
    flags,
    search,
    environmentId: environment.id,
    language: i18n.language,
    nameOf: personOf,
  });

  const create = CreateFlag(html, {
    props: { projectId: project.id, userId: user.id },
  });

  const toolbar = html.div
    .class(
      "top-15 z-3 flex h-(--bar) items-start gap-2 bg-page px-6 max-tablet:items-center max-tablet:px-4 tablet:[@media(min-height:35.0625rem)]:sticky"
    )
    .children(
      html.p
        .class(
          "leading-8 text-soft tabular-nums tablet:ms-auto pointer-coarse:leading-11 max-tablet:me-auto"
        )
        .children(i18n.text("flags.count", { count: list.count })),
      Button(html, {
        onPress: onArrange({ ...search, ...regrouped(search) }),
        variant: list.isGrouped ? "framed" : "quiet",
      })
        .class("max-tablet:hidden")
        .attr("aria-pressed", `${list.isGrouped}`)
        .children(Icon(html, "rows"), i18n.text("flags.group")),
      create
    );

  return Page(html, {
    bar: [
      SwitchLinks(html, {
        items: Arr.map(options.environments, ({ id, key, name }) => ({
          href: AppRoute.Flags.href({
            params,
            search: { ...search, env: key },
          }),
          isCurrent: id === environment.id,
          label: name,
        })),
        label: i18n.text("flags.environment"),
      }),
    ],
    children: [
      flags.length === 0
        ? Empty(html, {
            action: [create],
            lead: i18n.text("flags.none.lead"),
            title: i18n.text("flags.none.title"),
          })
        : html.div
            .class(
              "@container/list isolate mx-auto max-w-360 [--bar:2.75rem] [--cols:2.125rem] pointer-coarse:[--bar:3.375rem] pointer-coarse:[--cols:2.75rem]"
            )
            .children(
              toolbar,
              FlagTable(html, {
                i18n,
                list,
                now,
                personOf,
                environmentName: environment.name,
                onSort: (column) =>
                  onArrange({ ...search, ...sortedBy(search, column) }),
                projectKey: project.key,
              })
            ),
      ConnectionNotice(html, { i18n, isLost: options.isLost }),
    ],
    isFlush: true,
    title: i18n.text("flags.title"),
  });
};

/** The page with all flags of a project in one environment, as the address says. */
export const FlagList = <M>(html: Html.H<M>, options: FlagListOptions<M>) => {
  const { environments, i18n, route } = options;
  const { params, search } = route;

  return Arr.findFirst(environments, ({ key }) => key === search.env).pipe(
    Option.orElse(() => Arr.head(environments)),
    Option.match({
      onNone: () =>
        Page(html, {
          children: [
            Empty(html, {
              action: [
                LinkButton(html, {
                  href: AppRoute.Settings.href({ params }),
                }).children(i18n.text("flags.noEnvironment.open")),
              ],
              lead: i18n.text("flags.noEnvironment.lead"),
              title: i18n.text("flags.noEnvironment.title"),
            }),
          ],
          title: i18n.text("flags.title"),
        }),
      onSome: (environment) => InEnvironment(html, { ...options, environment }),
    })
  );
};
