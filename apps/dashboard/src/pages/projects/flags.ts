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

import { shownPage } from "#dashboard/api/shown-page.ts";
import { nextAttempt } from "#dashboard/components/page-state/guarded-page.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import {
  firstRows,
  moreRows,
  questionOf,
} from "#dashboard/domain/flag-question.ts";
import { CreateFlag } from "#dashboard/flags/details/create-flag.ts";
import { CurrentTime } from "#dashboard/flags/queries/current-time.ts";
import {
  ListEnvironments,
  ofProject,
} from "#dashboard/projects/queries/list-environments.ts";
import { ListFlags } from "#dashboard/projects/queries/list-flags.ts";
import { WatchVersion } from "#dashboard/projects/queries/watch-version.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FlagsContent } from "./flags-content.ts";
import {
  RefreshFlags,
  RetryFlags,
  environmentIn,
  flagsStatus,
} from "./loaded-flags.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  CrashedPage: { key: Schema.String },
  FoundOutdated: {},
  PressedRetry: {},
  WantedMore: {},
});

const Events = UiSchema.TaggedEnum({ LoadedFlags: {} });

const Definition = Html.component({
  children: ({ props: { project, route, user } }) => ({
    create: Component.child(CreateFlag, {
      props: { projectId: project.id, route, user },
    }),
  }),
  events: Events,
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    hasReturned: Schema.Boolean,
    held: Schema.optional(ListFlags.args),
    rows: Schema.Struct({ count: Schema.Natural, query: Schema.String }),
  }),
  name: "FlagsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: AppRoute.subset(["Flags"]),
    user: UserSchema,
  }),
  queries: {
    current: {
      args: ({ model: { rows }, props: { project, route }, queries, reads }) =>
        environmentIn(queries, route).pipe(
          Option.map(({ id }) =>
            questionOf(route.search, {
              environmentId: id,
              language: reads.i18n.language,
              projectId: project.id,
            })
          ),
          Option.map((question) => ({
            ...question,
            rows: rows.query === question.query ? rows.count : firstRows,
          })),
          Option.getOrUndefined
        ),
      dropPrevious: true,
      onChange: () => Message.ArrivedAnswer(),
      query: ListFlags,
      restore: false,
    },
    environments: {
      args: ofProject,
      onChange: () => Message.ArrivedAnswer(),
      query: ListEnvironments,
    },
    held: {
      args: ({ model }) => model.held,
      dropPrevious: true,
      query: ListFlags,
      restore: false,
    },
    now: {
      args: () => ({}),
      onChange: () => Message.ArrivedAnswer(),
      query: CurrentTime,
    },
    version: {
      args: ofProject,
      onChange: () => Message.ArrivedAnswer(),
      query: WatchVersion,
      restore: false,
    },
  },
  reads: { i18n: Texts },
  restore: ({ held: _, ...model }) => ({ ...model, hasReturned: true }),
});

const hearAnswer = Definition.update((state) => {
  const next = state.queries.current.pipe(
    AsyncResult.value,
    Option.match({
      onNone: () => state,
      onSome: ({ asked, question }) =>
        state.evolve({ held: { ...question, rows: asked } }),
    })
  );

  return flagsStatus(state.queries, state.props.route) === "loading"
    ? next
    : next.emit(Events.LoadedFlags());
});

/**
 * The list of the flags of a project. `LoadedFlags` says that it has the first flags, or an error to
 * show. Back to the list finds the same place, also when the flags have to load again. If they do not
 * load, a retry still finds the open filter, its text and the number of flags, but starts at the top.
 * When a search does not get through, the flags from before stay.
 */
export const FlagsPage = Definition.make({
  head: ({ reads: { i18n } }) => [Head.title(i18n.text("flags.title"))],
  init: () => ({
    attempt: 0,
    crashedKey: "",
    hasReturned: false,
    rows: { count: firstRows, query: "" },
  }),
  subscriptions: ({ model, props, queries }) => [
    model.hasReturned &&
      !AsyncResult.isFailure(queries.current) &&
      flagsStatus(queries, props.route) === "loading" &&
      Router.unsettled,
  ],
  update: {
    ArrivedAnswer: hearAnswer,
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    FoundOutdated: (state) => state.run(RefreshFlags.make()),
    PressedRetry: (state) =>
      state
        .evolve({ attempt: nextAttempt(state.model) })
        .run(RetryFlags.make()),
    WantedMore: (state) =>
      Option.match(shownPage(state.queries), {
        onNone: () => state.model,
        onSome: ({ question: { query }, rows }) =>
          state.evolve({ rows: { count: moreRows(rows.length), query } }),
      }),
  },
  view: (html, { attempt, crashedKey }) => {
    const { project, route } = html.props;
    const loaded = html.queries;

    const key = `${attempt}`;
    const hasCrashed = key === crashedKey;

    const create = html.children.create();

    const page = FlagsContent(html, {
      create: [create],
      guard: { hasCrashed, key, onCrash: Message.CrashedPage({ key }) },
      i18n: html.reads.i18n,
      onMore: Message.WantedMore(),
      onOutdated: Message.FoundOutdated(),
      loaded,
      project,
      route,
    });

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: {
        size: "page",
        status: hasCrashed ? "unknown" : flagsStatus(loaded, route),
      },
      slots: { page },
    });
  },
});
