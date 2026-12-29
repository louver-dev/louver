import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { allowedList, isRefused, liveItems } from "../../api/known-items.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { Drafts } from "../../flag-config/drafts/drafts.ts";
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
import { arrivedList } from "./arrived-list.ts";
import { FlagsContent, FlagsRoute } from "./flags-content.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedList: {},
  CrashedPage: { key: Schema.String },
  LostAccess: {},
  PressedRetry: {},
});

const Events = UiSchema.TaggedEnum({ LoadedFlags: {} });

const RetryFlags = loadAgain("flags/RetryFlags", ListEnvironments, WatchFlags);

/**
 * The list of all flags of a project, or the page of the one in the address. `LoadedFlags` says that
 * it has the data, or an error to show. Back to the list finds the same place, also when the flags
 * have to load again. If they do not load, a retry still finds the open filter, its text and the
 * number of flags, but starts at the top. Back to a flag does not wait for the list.
 */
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
    /** The page that the person came back to with Back or Forward. */
    returnedTo: Schema.optional(Schema.Literals(["Flag", "Flags"])),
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
      onChange: () => Message.ArrivedList(),
      query: ListEnvironments,
    },
    flags: {
      args: ofProject,
      onChange: (result) =>
        whenRefused(() => Message.LostAccess())(result) ??
        Message.ArrivedList(),
      query: WatchFlags,
      restore: false,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
  restore: (model, { route }) => ({ ...model, returnedTo: route._tag }),
}).make({
  head: ({ props: { route }, reads: { i18n } }) => [
    Head.title(
      i18n.text(AppRoute.guards.Flag(route) ? "flag.title" : "flags.title")
    ),
  ],
  init: () => ({ attempt: 0, crashedKey: "" }),
  subscriptions: ({ model: { returnedTo }, queries: { flags } }) => [
    returnedTo === "Flags" && AsyncResult.isInitial(flags) && Router.unsettled,
  ],
  update: {
    ArrivedList: (state) => {
      const { environments, flags } = state.queries;

      const next = arrivedList(
        { projectId: state.props.project.id, shelf: "flags" },
        { environments, items: liveItems(flags) }
      ).pipe(
        Option.match({
          onNone: () => state,
          onSome: (message) => state.send(Drafts, message),
        })
      );

      const needed = state.model.returnedTo === "Flag" ? environments : flags;

      return loadStatus(environments, needed) === "loading"
        ? next
        : next.emit(Events.LoadedFlags());
    },
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) =>
      state
        .evolve({
          attempt: (attempt) =>
            attempt + Number(state.model.crashedKey === `${attempt}`),
        })
        .run(RetryFlags.make()),
  },
  view: (html, { attempt, crashedKey, returnedTo }) => {
    const { project, route, user } = html.props;
    const { environments, now, people } = html.queries;
    const list = allowedList(html.queries.flags);

    const flags =
      returnedTo === "Flag" ? AsyncResult.success([]) : liveItems(list);

    const items = AsyncResult.value(flags);

    const { i18n } = html.reads;

    const pageKey = `${attempt}`;
    const hasCrashed = pageKey === crashedKey;

    const guard = {
      hasCrashed,
      key: pageKey,
      onCrash: Message.CrashedPage({ key: pageKey }),
    };

    const page = Option.all({
      environments: AsyncResult.value(environments),
      flags:
        returnedTo === undefined
          ? items
          : items.pipe(Option.getOrUndefined, Option.some),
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
          isLost:
            Option.isSome(items) &&
            !isRefused(list) &&
            (list.waiting || loadStatus(list) !== "ready"),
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
