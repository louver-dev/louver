import { EntityKeySchema } from "@louver/contracts/key";
import { ProjectSchema } from "@louver/contracts/project/project";
import { SearchMenu } from "@louver/ui/search-menu";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { withoutFilters } from "../../domain/filters.ts";
import { jumpList } from "../../domain/jump-list.ts";
import { Texts } from "../../i18n.ts";
import { nameOf } from "../../projects/name-of.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute, WorkspaceRoute, flagRoute } from "../../routes.ts";
import { WatchFlags } from "../queries/watch-flags.ts";
import { JumpResult } from "./jump-result.ts";

const Message = UiSchema.TaggedEnum({
  ChangedPage: {},
  Picked: { value: Schema.String },
  PressedShortcut: {},
  Toggled: { isOpen: Schema.Boolean },
  Typed: { query: Schema.String },
});

const everything = "/";

const isKey = Schema.is(EntityKeySchema);

const JumpInput = Html.ref("JumpSearch", "input");

const flagOf = (route: typeof WorkspaceRoute.Type) =>
  AppRoute.guards.Flag(route)
    ? Option.some(route.params.flagKey)
    : Option.none();

const environmentOf = (route: typeof WorkspaceRoute.Type) =>
  AppRoute.guards.Flag(route) ? Struct.pick(route.search, ["env"]) : {};

const isAway = AppRoute.isAnyOf(["Flags", "Home"]);

/**
 * The search beside every page but the flag list. It leads to a flag. Before a person types, it
 * offers the flags that they opened last and the ones that changed last.
 *
 * Keep it on the list, too, where it shows nothing: it remembers which flags were open.
 */
export const JumpSearch = Html.component({
  message: Message,
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    isUsed: Schema.Boolean,
    opened: Schema.Array(EntityKeySchema),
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
  reads: { i18n: Texts },
}).make({
  init: ({ props }) => ({
    isOpen: false,
    isUsed: false,
    opened: Option.toArray(flagOf(props.route)),
    query: "",
  }),
  onPropsChange: (props, previous) =>
    AppRoute.printPath(props.route) === AppRoute.printPath(previous.route)
      ? undefined
      : Message.ChangedPage(),
  subscriptions: ({ props }) => [
    !isAway(props.route) &&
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
    ChangedPage: (state) =>
      state.evolve({
        isOpen: false,
        isUsed: false,
        opened: (opened) =>
          Arr.dedupe([...Option.toArray(flagOf(state.props.route)), ...opened]),
        query: "",
      }),
    Picked: (state, { value }) => {
      const { project, route } = state.props;
      const params = { projectKey: project.key };
      const search = environmentOf(route);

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
        .run(HtmlCommand.Focus.make({ ref: JumpInput }).pipe(Command.asNoop)),
    Toggled: (state, { isOpen }) => state.evolve({ isOpen, isUsed: true }),
    Typed: (state, { query }) => state.evolve({ query }),
  },
  view: (html, { isOpen, opened, query }) => {
    const { i18n } = html.reads;
    const { flags, environments, people } = html.queries;
    const { route } = html.props;
    const current = flagOf(route);

    if (isAway(route)) {
      return html.div.class("hidden");
    }

    const loaded = Option.all({
      environment: AsyncResult.value(environments).pipe(
        Option.flatMap(Arr.head)
      ),
      flags: AsyncResult.value(flags),
    });

    const { groups, total } = Option.match(loaded, {
      onNone: () => ({ groups: [], total: 0 }),
      onSome: ({ environment, flags: known }) =>
        jumpList({
          current,
          opened,
          query,
          environmentId: environment.id,
          flags: known,
          language: i18n.language,
          nameOf: nameOf(
            AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
            i18n
          ),
        }),
    });

    const results = Arr.map(groups, ({ kind, rows }) => ({
      items: Arr.map(rows, (listed) => ({
        content: JumpResult(html, { current, i18n, listed, query }),
        label: listed.flag.name,
        value: listed.flag.key,
      })),
      label: kind === "hits" ? undefined : i18n.text(`jump.${kind}`),
    }));

    const shown = Arr.flatMap(results, ({ items }) => items).length;

    const more = {
      items: [
        {
          content: [
            html.span
              .class("font-semibold text-soft")
              .children(i18n.text("jump.all", { count: total })),
          ],
          label: i18n.text("jump.all", { count: total }),
          value: everything,
        },
      ],
    };

    return html.search
      .class(
        "z-2 mx-auto block max-w-360 max-tablet:border-b max-tablet:border-line max-tablet:bg-rail max-tablet:px-4 max-tablet:pb-3 tablet:sticky tablet:top-0 tablet:h-0"
      )
      .children(
        html.div
          .class("tablet:absolute tablet:end-6 tablet:top-3 tablet:w-85")
          .children(
            SearchMenu(html, {
              clear: {
                label: i18n.text("flags.searchClear"),
                onPress: Message.Typed({ query: "" }),
              },
              closeLabel: i18n.text("jump.close"),
              element: html.input.ref(JumpInput).attrs({
                "aria-keyshortcuts": "/ Meta+K Control+K",
                enterkeyhint: "go",
              }),
              groups: total > shown ? [...results, more] : results,
              isOpen:
                isOpen &&
                (Option.isSome(loaded) || AsyncResult.isFailure(flags)),
              label: i18n.text("jump.label"),
              none: Option.isSome(loaded)
                ? i18n.text("jump.none", { query: Str.trim(query) })
                : i18n.text("unavailable.title"),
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
