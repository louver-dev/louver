import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { Page } from "../../components/page.ts";
import { Unavailable } from "../../components/placeholder/unavailable.ts";
import { ListSearchSchema } from "../../domain/list-search.ts";
import { FlagList } from "../../flags/components/flag-list.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { Texts } from "../../i18n.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { ListProjects } from "../../projects/queries/list-projects.ts";
import { AppRoute } from "../../routes.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";

const Message = UiSchema.TaggedEnum({
  Arranged: { search: ListSearchSchema },
  LostAccess: {},
  PressedRetry: {},
});

const CheckAccess = Command.make("CheckAccess", {}, () =>
  Query.invalidate(GetCurrentUser, ListProjects).pipe(Effect.as(Component.noop))
);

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
    Arranged: (state, { search }) =>
      state.run(
        Router.patchSearch(AppRoute, state.props.route, search, {
          history: "push",
        }).pipe(Command.asNoop)
      ),
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) => state.run(Retry.make()),
  },
  view: (html) => {
    const { project, route, user } = html.props;
    const { flags, now, people, environments } = html.queries;
    const { i18n } = html.reads;
    const title = i18n.text("flags.title");

    const known = Option.all({
      environments: AsyncResult.value(environments),
      flags: AsyncResult.value(flags),
      now: AsyncResult.value(now),
    });

    if (Option.isNone(known)) {
      return AsyncResult.isFailure(flags) || AsyncResult.isFailure(environments)
        ? html.div
            .class("mx-auto max-w-120 px-6 py-[18vh]")
            .children(
              Unavailable(html, { i18n, onRetry: Message.PressedRetry() })
            )
        : Page(html, { children: [], title });
    }

    return FlagList(html, {
      ...known.value,
      i18n,
      project,
      route,
      user,
      isLost: flags.waiting,
      onArrange: (search) => Message.Arranged({ search }),
      people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
    });
  },
});
