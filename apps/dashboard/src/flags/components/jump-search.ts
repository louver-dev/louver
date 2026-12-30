import { isSearch } from "@louver/contracts/flag/search";
import { EntityKeySchema } from "@louver/contracts/key";
import { ProjectSchema } from "@louver/contracts/project/project";
import { SearchMenu } from "@louver/ui/search-menu";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { KeptCurrent } from "../../projects/components/kept-current.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { WatchVersion } from "../../projects/queries/watch-version.ts";
import { AppRoute, WorkspaceRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { FindFlags } from "../queries/find-flags.ts";
import { Visits } from "../visits.ts";
import { jumpResults } from "./jump-result.ts";
import {
  RefreshHits,
  foundIn,
  isSettled,
  reasonFor,
  retryAfterProblem,
} from "./search-data.ts";
import { isFor, resultRoute, searchTarget } from "./search-target.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  ChangedPage: {},
  ClearedSearch: {},
  Closed: {},
  FoundOutdated: {},
  LeftSearch: {},
  PickedResult: { value: Schema.String },
  PressedEarlyEnter: {},
  PressedShortcut: {},
  SubmittedSearch: {},
  Toggled: { isOpen: Schema.Boolean },
  TypedQuery: { query: Schema.String },
});

const JumpInput = Html.ref("JumpSearch", "input");

const focusInput = HtmlCommand.Focus.make({ ref: JumpInput }).pipe(
  Command.asNoop
);

const ModelSchema = Schema.Struct({
  hasAnswered: Schema.Boolean,
  isOpen: Schema.Boolean,
  isSubmitted: Schema.Boolean,
  place: Schema.optional(
    Schema.Struct({
      current: Schema.optionalKey(EntityKeySchema),
      opened: Schema.Array(EntityKeySchema),
    })
  ),
  query: Schema.String,
});

const start = () => ({
  hasAnswered: false,
  isOpen: false,
  isSubmitted: false,
  query: "",
});

const mostOpened = 100;

const Definition = Html.component({
  message: Message,
  model: ModelSchema,
  name: "JumpSearch",
  props: Schema.Struct({ project: ProjectSchema, route: WorkspaceRoute }),
  queries: {
    environments: {
      args: ({ model, props }) =>
        model.place === undefined ? undefined : { projectId: props.project.id },
      dropPrevious: true,
      onChange: () => Message.ArrivedAnswer(),
      query: ListEnvironments,
    },
    hits: {
      args: ({ model: { place, query }, props, queries, reads }) =>
        AsyncResult.value(queries.environments).pipe(
          Option.flatMap(
            (known) => searchTarget(known, props.route).environment
          ),
          Option.filter(() => place !== undefined),
          Option.map(({ id }) => ({
            ...place,
            environmentId: id,
            language: reads.i18n.language,
            opened: isSearch(query) ? [] : (place?.opened ?? []),
            projectId: props.project.id,
            query: Str.trim(query),
          })),
          Option.getOrUndefined
        ),
      onChange: () => Message.ArrivedAnswer(),
      query: FindFlags,
      restore: false,
    },
    version: {
      args: ({ model, props }) =>
        model.place === undefined ? undefined : { projectId: props.project.id },
      dropPrevious: true,
      query: WatchVersion,
      restore: false,
    },
  },
  reads: { i18n: Texts, visits: Visits },
  restore: (model) => (model.isOpen ? model : start()),
});

const open = Definition.update("PressedShortcut", (state) => {
  const { route } = state.props;
  const retries = retryAfterProblem(state.queries);

  return state
    .evolve({
      hasAnswered: state.model.hasAnswered && Arr.isReadonlyArrayEmpty(retries),
      isOpen: true,
      isSubmitted: false,
      place: {
        opened: Arr.take(state.reads.visits.flags, mostOpened),
        ...(AppRoute.guards.Flag(route) && { current: route.params.flagKey }),
      },
    })
    .run(...retries);
});

const goTo = Definition.update("PickedResult", (state, { value }) => {
  const { model, props, queries } = state;

  const environments = AsyncResult.value(queries.environments).pipe(
    Option.getOrElse(() => [])
  );

  const closed = model.hasAnswered
    ? state.evolve({ isOpen: false, isSubmitted: false })
    : state.set(start());

  return closed.run(
    Router.push(
      AppRoute,
      resultRoute(value, {
        environments,
        projectKey: props.project.key,
        query: model.query,
        route: props.route,
      })
    ).pipe(Command.asNoop)
  );
});

const submit = Definition.update("PressedEarlyEnter", (state) => {
  const { model, props, queries } = state;
  const known = foundIn(queries, props.project.id);
  const found = Option.filter(known, isFor(model.query));

  if (Option.isNone(found) && (queries.hits.waiting || !isSettled(queries))) {
    return state.evolve({
      hasAnswered: model.hasAnswered && Option.isSome(known),
      isSubmitted: true,
    });
  }

  return found.pipe(
    Option.flatMap(({ groups }) =>
      Arr.head(Arr.flatMap(groups, ({ rows }) => rows))
    ),
    Option.match({
      onNone: () => state.evolve({ hasAnswered: true, isSubmitted: false }),
      onSome: ({ key }) => goTo(state, Message.PickedResult({ value: key })),
    })
  );
});

/**
 * The search beside every page but the flag list. It leads to a flag. Before a person types, it
 * offers the flags that they opened last and the ones that changed last. While it is open, its
 * results stay current. When it has nothing to search in, it says why, and it loads the flags again
 * the next time that it opens. Enter waits for the results of the typed text.
 */
export const JumpSearch = Definition.make({
  init: start,
  onPropsChange: (props, previous) =>
    AppRoute.printPath(props.route) === AppRoute.printPath(previous.route)
      ? undefined
      : Message.ChangedPage(),
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      { key: "/", message: Message.PressedShortcut() },
      {
        key: "k",
        message: Message.PressedShortcut(),
        mod: true,
        whileTyping: true,
      },
    ]),
  ],
  update: {
    ArrivedAnswer: (state) => {
      if (state.model.isSubmitted) {
        return submit(state, Message.PressedEarlyEnter());
      }

      return isSettled(state.queries)
        ? state.evolve({ hasAnswered: true })
        : state.model;
    },
    ChangedPage: (state) =>
      state.model.hasAnswered
        ? state.evolve({ isOpen: false, isSubmitted: false })
        : start(),
    ClearedSearch: (state) =>
      state.evolve({ isSubmitted: false, query: "" }).run(focusInput),
    Closed: (state) => (state.model.isOpen ? state.model : start()),
    FoundOutdated: (state) => state.run(RefreshHits.make()),
    LeftSearch: (state) => state.evolve({ isSubmitted: false }),
    PickedResult: goTo,
    PressedEarlyEnter: (state, message) =>
      isSearch(state.model.query) ? submit(state, message) : state.model,
    PressedShortcut: (state, message) => open(state, message).run(focusInput),
    SubmittedSearch: (state) => {
      const { isOpen, query } = state.model;

      const isAnswered = Option.exists(
        foundIn(state.queries, state.props.project.id),
        isFor(query)
      );

      return isOpen && isSearch(query) && !isAnswered
        ? submit(state, Message.PressedEarlyEnter())
        : state.model;
    },
    Toggled: (state, { isOpen }) => {
      if (isOpen) {
        return open(state, Message.PressedShortcut());
      }

      return state.model.hasAnswered
        ? state.evolve({ isOpen, isSubmitted: false })
        : start();
    },
    TypedQuery: (state, { query }) =>
      state.evolve({ isSubmitted: false, query }),
  },
  view: (html, model) => {
    const { place, query } = model;
    const { i18n } = html.reads;
    const { hits, version } = html.queries;
    const found = foundIn(html.queries, html.props.project.id);

    const groups = Option.match(found, {
      onNone: () => [],
      onSome: (known) =>
        jumpResults(html, { current: place?.current, found: known, i18n }),
    });

    const isEarly = Option.exists(found, (known) => !isFor(query)(known));

    return html.search
      .class(
        "z-2 mx-auto block max-w-360 max-tablet:border-b max-tablet:border-line max-tablet:bg-rail max-tablet:px-4 max-tablet:pb-3 tablet:sticky tablet:top-0 tablet:h-0"
      )
      .children(
        html.div
          .class("tablet:absolute tablet:end-6 tablet:top-3 tablet:w-85")
          .children(
            SearchMenu(html, {
              groups,
              clear: {
                label: i18n.text("flags.searchClear"),
                onPress: Message.ClearedSearch(),
              },
              closeLabel: i18n.text("jump.close"),
              element: html.input
                .ref(JumpInput)
                .attrs({
                  "aria-keyshortcuts": "/ Meta+K Control+K",
                  enterkeyhint: "go",
                })
                .on("focusout", Message.LeftSearch()),
              isOpen: model.isOpen && model.hasAnswered,
              label: i18n.text("jump.label"),
              none: reasonFor(i18n, html.queries, query),
              onClosed: Message.Closed(),
              onEarlyEnter: isEarly ? Message.PressedEarlyEnter() : undefined,
              onPick: (value) => Message.PickedResult({ value }),
              onSubmit: Message.SubmittedSearch(),
              onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
              onUpdate: (text) => Message.TypedQuery({ query: text }),
              shortcut: "/",
              value: query,
            })
          ),
        model.isOpen &&
          KeptCurrent(html, {
            newest: version,
            onOutdated: Message.FoundOutdated(),
            shown: hits,
          })
      );
  },
});
