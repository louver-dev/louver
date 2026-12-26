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

import { liveItems } from "../../api/live-query.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { CreateFlag } from "../../flags/details/create-flag.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { CheckAccess, whenRefused } from "../../projects/check-access.ts";
import {
  ListEnvironments,
  ofProject,
} from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { FlagsContent } from "./flags-content.ts";

const Message = UiSchema.TaggedEnum({
  Arrived: {},
  Crashed: { key: Schema.String },
  LostAccess: {},
  PressedRetry: {},
});

const Events = UiSchema.TaggedEnum({ Loaded: {} });

const Retry = loadAgain(ListEnvironments, WatchFlags);

const FlagsRoute = AppRoute.subset(["Flags", "Flag"]);

/** The list of all flags of a project, or the page of the one in the address. `Loaded` says that it has the data, or an error to show. */
export const FlagsPage = Html.component({
  children: ({ props: { project, route, user } }) => ({
    create:
      AppRoute.guards.Flags(route) &&
      Component.child(CreateFlag, {
        props: { projectId: project.id, route, user },
      }),
  }),
  events: Events,
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
  }),
  name: "FlagsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: FlagsRoute,
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ofProject,
      onChange: () => Message.Arrived(),
      query: ListEnvironments,
    },
    flags: {
      args: ofProject,
      onChange: (result) =>
        whenRefused(() => Message.LostAccess())(result) ?? Message.Arrived(),
      query: WatchFlags,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ props: { route }, reads: { i18n } }) => [
    Head.title(
      i18n.text(AppRoute.guards.Flag(route) ? "flag.title" : "flags.title")
    ),
  ],
  init: () => ({ attempt: 0, crashedKey: "" }),
  update: {
    Arrived: (state) => {
      const { environments, flags } = state.queries;

      const next = Option.all({
        environments: AsyncResult.value(environments),
        flags: flags.pipe(liveItems, AsyncResult.value),
      }).pipe(
        Option.match({
          onNone: () => state,
          onSome: (known) =>
            state.send(
              Drafts,
              DraftsMessage.ArrivedFlags({
                environmentIds: Arr.map(known.environments, ({ id }) => id),
                flagIds: Arr.map(known.flags, ({ id }) => id),
                projectId: state.props.project.id,
              })
            ),
        })
      );

      return loadStatus(environments, flags) === "loading"
        ? next
        : next.emit(Events.Loaded());
    },
    Crashed: (state, { key }) => state.evolve({ crashedKey: key }),
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) =>
      state.evolve({ attempt: (attempt) => attempt + 1 }).run(Retry.make()),
  },
  view: (html, { attempt, crashedKey }) => {
    const { project, route, user } = html.props;
    const { environments, flags, now, people } = html.queries;
    const { i18n } = html.reads;

    const flagKey = AppRoute.guards.Flag(route) ? route.params.flagKey : "";
    const pageKey = `${flagKey}#${attempt}`;
    const hasCrashed = pageKey === crashedKey;

    const guard = {
      hasCrashed,
      key: pageKey,
      onCrash: Message.Crashed({ key: pageKey }),
    };

    const page = Option.all({
      environments: AsyncResult.value(environments),
      flags: flags.pipe(liveItems, AsyncResult.value),
      now: AsyncResult.value(now),
    }).pipe(
      Option.map((known) =>
        FlagsContent(html, {
          ...known,
          guard,
          i18n,
          project,
          route,
          user,
          create: [html.children.create()],
          isLost: flags.waiting,
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
        })
      ),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: {
        size: "page",
        status: hasCrashed ? "unknown" : loadStatus(environments, flags, now),
      },
      slots: { page },
    });
  },
});
