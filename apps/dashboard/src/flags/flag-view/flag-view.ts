import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { UserSchema } from "@louver/contracts/user/user";
import { TabLinks } from "@louver/ui/tab-links";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Html from "effect/ui/html/Html";

import { SubPage } from "../../components/page.ts";
import { revisionIn } from "../../domain/serving.ts";
import { Texts } from "../../i18n.ts";
import { nameOf } from "../../projects/name-of.ts";
import { AppRoute } from "../../routes.ts";
import { Drafts, hasDraft } from "../drafts/drafts.ts";
import { LastList, listHref } from "../last-list.ts";
import { EnvironmentTabs } from "./environment-tabs.ts";
import { FlagInEnvironment } from "./flag-in-environment.ts";
import { FlagPartSchema, partOf, partSearch } from "./flag-part.ts";
import { FlagSummary } from "./flag-summary.ts";

const PropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  now: Schema.Date,
  people: Schema.Array(UserSchema),
  route: AppRoute.subset(["Flag"]),
  user: UserSchema,
});

/** What the page of a flag shows. */
export type FlagViewProps = typeof PropsSchema.Type;

/** A flag in the environment of the address, with links to its other environments and parts. */
export const FlagView = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "FlagView",
  props: PropsSchema,
  reads: { drafts: Drafts, i18n: Texts, lastList: LastList },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { environment, environments, flag, now, people, route, user } =
      html.props;

    const { drafts, i18n, lastList } = html.reads;
    const { params, search } = route;
    const part = partOf(search);

    const revision = revisionIn(flag, environment.id);

    const partLinks = Arr.map(FlagPartSchema.literals, (name) => ({
      count: name === "history" ? revision : undefined,
      href: AppRoute.Flag.href({
        params,
        search: { ...Struct.pick(search, ["env"]), ...partSearch[name] },
      }),
      isCurrent: name === part,
      label: i18n.text(`flag.view.${name}`),
    }));

    return SubPage(html, {
      back: {
        href: listHref(lastList, {
          env: search.env,
          projectKey: params.projectKey,
        }),
        label: i18n.text("flag.back"),
      },
      children: [
        FlagSummary(html, {
          environment,
          flag,
          i18n,
          now,
          personOf: nameOf(people, i18n),
        }),
        html.div.class("mt-5").children(
          EnvironmentTabs(html, {
            environments,
            flag,
            i18n,
            current: environment,
            hasDraft: (environmentId) =>
              hasDraft(drafts, { environmentId, flagId: flag.id }),
            hrefOf: (env) =>
              AppRoute.Flag.href({ params, search: { ...search, env } }),
          })
        ),
        html.div.class("mt-5").children(
          TabLinks(html, {
            items: partLinks,
            label: i18n.text("flag.view.label"),
          })
        ),
        FlagInEnvironment(html, {
          key: `${flag.id} ${environment.id}`,
          props: { environment, environments, flag, people, route, user },
        }),
      ],
      title: flag.name,
    });
  },
});
