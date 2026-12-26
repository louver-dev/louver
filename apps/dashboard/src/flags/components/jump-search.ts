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

import { liveItems } from "../../api/live-query.ts";
import {
  ProblemSchema,
  loadAgain,
  loadStatus,
} from "../../components/page-state/load.ts";
import type { QueryResult } from "../../components/page-state/load.ts";
import { withoutFilters } from "../../domain/filters.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute, WorkspaceRoute, flagRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { WatchFlags } from "../queries/watch-flags.ts";
import { Visits } from "../visits.ts";
import { jumpResults } from "./jump-result.ts";
import { searchTarget } from "./search-target.ts";

const Message = UiSchema.TaggedEnum({
  ChangedPage: {},
  Cleared: {},
  Picked: { value: Schema.String },
  PressedShortcut: {},
  Toggled: { isOpen: Schema.Boolean },
  Typed: { query: Schema.String },
});

const isKey = Schema.is(EntityKeySchema);

const JumpInput = Html.ref("JumpSearch", "input");

const focusInput = HtmlCommand.Focus.make({ ref: JumpInput }).pipe(
  Command.asNoop
);

const Retry = loadAgain(ListEnvironments, WatchFlags);

const isProblem = Schema.is(ProblemSchema);

const retryAfterProblem = ({
  environments,
  flags,
}: Readonly<Record<"environments" | "flags", QueryResult>>) =>
  isProblem(loadStatus(environments, flags)) ? [Retry.make()] : [];

const flagOf = (route: typeof WorkspaceRoute.Type) =>
  AppRoute.guards.Flag(route)
    ? Option.some(route.params.flagKey)
    : Option.none();

/**
 * The search beside every page but the flag list. It leads to a flag. Before a person types, it
 * offers the flags that they opened last and the ones that changed last. When it has nothing to
 * search in, it says why, and it loads the flags again the next time that it opens.
 */
export const JumpSearch = Html.component({
  message: Message,
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    isUsed: Schema.Boolean,
    query: Schema.String,
  }),
  name: "JumpSearch",
  props: Schema.Struct({ project: ProjectSchema, route: WorkspaceRoute }),
  queries: {
    environments: {
      args: ({ model, props }) =>
        model.isUsed ? { projectId: props.project.id } : undefined,
      query: ListEnvironments,
    },
    flags: {
      args: ({ model, props }) =>
        model.isUsed ? { projectId: props.project.id } : undefined,
      query: WatchFlags,
    },
    people: {
      args: ({ model }) => (model.isUsed ? {} : undefined),
      query: ListPeople,
    },
  },
  reads: { i18n: Texts, visits: Visits },
}).make({
  init: () => ({ isOpen: false, isUsed: false, query: "" }),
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
    ChangedPage: () => ({ isOpen: false, isUsed: false, query: "" }),
    Cleared: (state) => state.evolve({ query: "" }).run(focusInput),
    Picked: (state, { value }) => {
      const { project, route } = state.props;
      const params = { projectKey: project.key };

      const { search } = searchTarget(
        AsyncResult.value(state.queries.environments).pipe(
          Option.getOrElse(() => [])
        ),
        route
      );

      return state.evolve({ isOpen: false, query: "" }).run(
        Router.push(
          AppRoute,
          isKey(value)
            ? flagRoute({ ...params, search, flagKey: value })
            : AppRoute.Flags({
                params,
                search: {
                  ...search,
                  ...withoutFilters,
                  group: "auto",
                  query: state.model.query,
                  sort: ["", "auto"],
                },
              })
        ).pipe(Command.asNoop)
      );
    },
    PressedShortcut: (state) =>
      state
        .evolve({ isOpen: true, isUsed: true })
        .run(focusInput, ...retryAfterProblem(state.queries)),
    Toggled: (state, { isOpen }) =>
      state
        .evolve({ isOpen, isUsed: true })
        .run(...(isOpen ? retryAfterProblem(state.queries) : [])),
    Typed: (state, { query }) => state.evolve({ query }),
  },
  view: (html, { isOpen, query }) => {
    const { i18n, visits } = html.reads;
    const { flags, environments, people } = html.queries;
    const { route } = html.props;
    const status = loadStatus(environments, flags);

    const hasNoEnvironment = AsyncResult.value(environments).pipe(
      Option.exists(Arr.isReadonlyArrayEmpty)
    );

    const none = isProblem(status)
      ? i18n.text(`unavailable.${status}`)
      : i18n.text("jump.none", { query: Str.trim(query) });

    const groups = Option.all({
      environment: AsyncResult.value(environments).pipe(
        Option.flatMap((known) => searchTarget(known, route).environment)
      ),
      flags: flags.pipe(liveItems, AsyncResult.value),
    }).pipe(
      Option.map((loaded) =>
        jumpResults(html, {
          ...loaded,
          i18n,
          query,
          current: flagOf(route),
          opened: visits.flags,
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
        })
      ),
      Option.getOrElse(() => [])
    );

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
                onPress: Message.Cleared(),
              },
              closeLabel: i18n.text("jump.close"),
              element: html.input.ref(JumpInput).attrs({
                "aria-keyshortcuts": "/ Meta+K Control+K",
                enterkeyhint: "go",
              }),
              isOpen: isOpen && status !== "loading",
              label: i18n.text("jump.label"),
              none: hasNoEnvironment ? i18n.text("jump.noEnvironment") : none,
              onPick: (value) => Message.Picked({ value }),
              onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
              onUpdate: (text) => Message.Typed({ query: text }),
              shortcut: "/",
              value: query,
            })
          )
      );
  },
});
