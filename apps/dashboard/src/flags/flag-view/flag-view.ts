import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { TabLinks } from "@louver/ui/tab-links";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { SubPage } from "../../components/page.ts";
import { revisionIn } from "../../domain/serving.ts";
import { Drafts, hasDraft } from "../../flag-config/drafts/drafts.ts";
import { canDelete, canEdit, peopleIn } from "../../projects/can-edit.ts";
import { nameOf } from "../../projects/name-of.ts";
import { ListMembers } from "../../projects/queries/list-members.ts";
import { AppRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { EditDetails } from "../details/edit-details.ts";
import { Visits, listHref } from "../visits.ts";
import { EnvironmentTabs } from "./environment-tabs.ts";
import { FlagInEnvironment } from "./flag-in-environment.ts";
import { FlagPartSchema, partOf, partSearch } from "./flag-part.ts";
import { FlagSummary, lastChangeIn } from "./flag-summary.ts";

/** What the page of a flag shows. `tags` are the ones of the whole project. */
export const FlagViewPropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  now: Schema.Date,
  people: Schema.Array(UserSchema),
  route: AppRoute.subset(["Flag"]),
  tags: Schema.Array(Schema.String),
  user: UserSchema,
});

const Events = UiSchema.TaggedEnum({ PressedDelete: {} });

const Message = UiSchema.TaggedEnum({ PressedDelete: {} });

/** A flag in the environment of the address, with links to its other environments and parts. */
export const FlagView = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "FlagView",
  props: FlagViewPropsSchema,
  queries: {
    members: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: ListMembers,
    },
  },
  reads: { drafts: Drafts, i18n: Texts, visits: Visits },
}).make({
  head: ({ props }) => [Head.title(props.flag.name)],
  init: () => ({}),
  update: {
    PressedDelete: (state) => state.emit(Events.PressedDelete()),
  },
  view: (html) => {
    const { environment, environments, flag, now, people } = html.props;
    const { route, tags, user } = html.props;

    const { drafts, i18n, visits } = html.reads;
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
      actions: canEdit(user, html.queries.members)
        ? [
            EditDetails(html, {
              key: flag.id,
              props: {
                environments,
                flag,
                people,
                tags,
                maintainers: peopleIn(people, html.queries.members),
              },
            }),
            canDelete(environments, user, html.queries.members) &&
              Button(html, {
                isDanger: true,
                onPress: Message.PressedDelete(),
                variant: "quiet",
              }).children(i18n.text("deleteFlag.open")),
          ]
        : undefined,
      back: {
        href: listHref(visits, {
          env: search.env,
          projectKey: params.projectKey,
        }),
        label: i18n.text("flag.back"),
      },
      children: [
        html.div.class("mt-5").children(
          EnvironmentTabs(html, {
            environments,
            flag,
            i18n,
            current: environment,
            hasDraft: (environmentId) =>
              hasDraft(drafts, {
                environmentId,
                flagId: flag.id,
                projectId: flag.projectId,
              }),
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
      lead: [
        FlagSummary(html, {
          environment,
          i18n,
          now,
          lastChange: lastChangeIn(flag, environment.id),
          subject: flag,
          personOf: nameOf(people, i18n),
        }),
      ],
      title: flag.name,
    });
  },
});
