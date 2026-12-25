import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { FlagList } from "../../flags/components/flag-list.ts";
import { NoEnvironment } from "../../flags/components/no-environment.ts";
import { CreateFlag } from "../../flags/details/create-flag.ts";
import { FlagAt, flagOfRoute } from "../../flags/flag-view/flag-at.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { Texts } from "../../i18n.ts";
import { CheckAccess, whenRefused } from "../../projects/check-access.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute } from "../../routes.ts";

const Message = UiSchema.TaggedEnum({
  LostAccess: {},
  PressedRetry: {},
});

const Retry = loadAgain(ListEnvironments, WatchFlags);

const FlagsRoute = AppRoute.subset(["Flags", "Flag"]);

/** The list of all flags of a project, or the page of the one in the address. */
export const FlagsPage = Html.component({
  children: ({ props: { project, route, user } }) => ({
    create:
      AppRoute.guards.Flags(route) &&
      Component.child(CreateFlag, {
        props: { projectId: project.id, route, user },
      }),
  }),
  message: Message,
  model: Schema.Struct({}),
  name: "FlagsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: FlagsRoute,
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListEnvironments,
    },
    flags: {
      args: ({ props }) => ({ projectId: props.project.id }),
      onChange: whenRefused(() => Message.LostAccess()),
      query: WatchFlags,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ props: { route }, queries, reads: { i18n } }) => [
    Head.title(
      FlagsRoute.match(route, {
        Flag: (one) =>
          queries.flags.pipe(
            AsyncResult.value,
            Option.flatMap((flags) => flagOfRoute(flags, one)),
            Option.match({
              onNone: () => i18n.text("flag.title"),
              onSome: ({ name }) => name,
            })
          ),
        Flags: () => i18n.text("flags.title"),
      })
    ),
  ],
  init: () => ({}),
  update: {
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) => state.run(Retry.make()),
  },
  view: (html) => {
    const { project, route, user } = html.props;
    const { environments, flags, now, people } = html.queries;
    const { i18n } = html.reads;

    const page = Option.all({
      environments: AsyncResult.value(environments),
      flags: AsyncResult.value(flags),
      now: AsyncResult.value(now),
    }).pipe(
      Option.map((known) => {
        const environment = Arr.findFirst(
          known.environments,
          ({ key }) => key === route.search.env
        ).pipe(Option.orElse(() => Arr.head(known.environments)));

        if (Option.isNone(environment)) {
          return NoEnvironment(html, { i18n, project });
        }

        const shared = {
          environment: environment.value,
          environments: known.environments,
          now: known.now,
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
          user,
        };

        return html.div.children(
          FlagsRoute.match(route, {
            Flag: (one) =>
              FlagAt(html, {
                key: one.params.flagKey,
                props: { ...shared, flags: known.flags, route: one },
              }),
            Flags: (list) =>
              FlagList(html, {
                props: { ...shared, flags: known.flags, route: list },
                slots: { create: html.div.children(html.children.create()) },
              }),
          }),
          ConnectionNotice(html, { i18n, isLost: flags.waiting })
        );
      }),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status: loadStatus(environments, flags, now) },
      slots: { page },
    });
  },
});
