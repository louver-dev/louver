import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { OtherUserSchema } from "@louver/contracts/user/listed-user";
import type { UserSchema } from "@louver/contracts/user/user";
import type * as Html from "effect/ui/html/Html";

import { ConnectionNotice } from "#dashboard/components/connection-notice.ts";
import { guardedPage } from "#dashboard/components/page-state/guarded-page.ts";
import type { GuardOptions } from "#dashboard/components/page-state/guarded-page.ts";
import { NoEnvironment } from "#dashboard/flags/components/no-environment.ts";
import { searchInEnvironment } from "#dashboard/flags/history/linked-revision.ts";
import { rightsIn } from "#dashboard/projects/can-edit.ts";
import type { Members, RightsSchema } from "#dashboard/projects/can-edit.ts";
import { InEnvironment } from "#dashboard/projects/components/in-environment.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { SegmentList } from "#dashboard/segments/list/segment-list.ts";
import type { KnownUsesSchema } from "#dashboard/segments/uses/known-uses.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { LateSegmentAt } from "./segment.ts";

const SegmentsRoute = AppRoute.subset(["Segments", "Segment"]);

/** What stands in `SegmentsPage` when its data is there. */
export const SegmentsContent = <M>(
  html: Html.H<M>,
  options: {
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly flags: readonly (typeof FlagOverviewSchema.Type)[];
    readonly guard: GuardOptions<M>;
    readonly i18n: Translator;
    /** Whether newer segments are on their way. */
    readonly isLoading: boolean;
    readonly knownUses: typeof KnownUsesSchema.Type;
    readonly members: Members;
    readonly now: Date;
    readonly people: readonly (typeof OtherUserSchema.Type)[];
    readonly project: typeof ProjectSchema.Type;
    readonly route: typeof SegmentsRoute.Type;
    readonly segments: readonly (typeof SegmentOverviewSchema.Type)[];
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { environments, guard, i18n, now, people, project } = options;
  const { members, route, segments, user } = options;
  const { text } = segmentsTexts(i18n);

  const rights: typeof RightsSchema.Type = rightsIn(
    { adminsOnly: false },
    user,
    members
  );

  return InEnvironment(html, {
    environments,
    env: route.search.env,
    hrefOf: (env) =>
      SegmentsRoute.match(route, {
        Segment: ({ params, search }) =>
          AppRoute.Segment.href({
            params,
            search: searchInEnvironment(search, env),
          }),
        Segments: ({ params, search }) =>
          AppRoute.Segments.href({ params, search: { ...search, env } }),
      }),
    none: () =>
      NoEnvironment(html, {
        i18n,
        project,
        lead: text("noEnvironment"),
        title: text("title"),
      }),
    page: (environment) => {
      const shared = {
        environment,
        environments,
        now,
        people,
        rights,
        segments,
      };

      const { flags, isLoading, knownUses } = options;

      return html.div.children(
        SegmentsRoute.match(route, {
          Segment: (one) =>
            guardedPage(
              html,
              LateSegmentAt(html, {
                props: {
                  ...shared,
                  flags,
                  isLoading,
                  knownUses,
                  user,
                  route: one,
                },
              }),
              guard
            ),
          Segments: (list) =>
            guardedPage(
              html,
              SegmentList(html, { props: { ...shared, route: list } }),
              guard
            ),
        }),
        ConnectionNotice(html, { i18n, isLost: isLoading })
      );
    },
  });
};
