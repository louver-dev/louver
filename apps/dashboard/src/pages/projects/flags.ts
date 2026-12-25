import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { Page } from "../../components/page.ts";
import { Unavailable } from "../../components/placeholder/unavailable.ts";
import { FlagList } from "../../flags/components/flag-list.ts";
import {
  NoEnvironment,
  NoFlags,
} from "../../flags/components/flags-missing.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { Texts } from "../../i18n.ts";
import { CheckAccess } from "../../projects/check-access.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute } from "../../routes.ts";

const Message = UiSchema.TaggedEnum({
  LostAccess: {},
  PressedRetry: {},
});

const Retry = Command.make("RetryFlags", {}, () =>
  Query.invalidate(ListEnvironments, WatchFlags).pipe(Effect.as(Component.noop))
);

/** All flags of a project in one environment. */
export const FlagsPage = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "FlagsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: AppRoute.subset(["Flags"]),
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListEnvironments,
    },
    flags: {
      args: ({ props }) => ({ projectId: props.project.id }),
      onChange: (flags) =>
        AsyncResult.error(flags).pipe(
          Option.filter(({ _tag }) => _tag !== "UiRpcError"),
          Option.map(() => Message.LostAccess()),
          Option.getOrUndefined
        ),
      query: WatchFlags,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("flags.title"))],
  init: () => ({}),
  update: {
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) => state.run(Retry.make()),
  },
  view: (html) => {
    const { project, route, user } = html.props;
    const { flags, now, people, environments } = html.queries;
    const { i18n } = html.reads;
    const title = i18n.text("flags.title");

    const loaded = Option.all({
      environments: AsyncResult.value(environments),
      flags: AsyncResult.value(flags),
      now: AsyncResult.value(now),
    });

    if (Option.isNone(loaded)) {
      return AsyncResult.isFailure(flags) || AsyncResult.isFailure(environments)
        ? html.div
            .class("mx-auto max-w-120 px-6 py-[18vh]")
            .children(
              Unavailable(html, { i18n, onRetry: Message.PressedRetry() })
            )
        : Page(html, { children: [], title });
    }

    const { search } = route;
    const known = loaded.value;

    const environment = Arr.findFirst(
      known.environments,
      ({ key }) => key === search.env
    ).pipe(Option.orElse(() => Arr.head(known.environments)));

    if (Option.isNone(environment)) {
      return NoEnvironment(html, { i18n, project });
    }

    return html.div.children(
      known.flags.length === 0
        ? NoFlags(html, { i18n, project, user })
        : FlagList(html, {
            props: {
              ...known,
              environment: environment.value,
              people: AsyncResult.value(people).pipe(
                Option.getOrElse(() => [])
              ),
              project,
              route,
              user,
            },
          }),
      ConnectionNotice(html, { i18n, isLost: flags.waiting })
    );
  },
});
