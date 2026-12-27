import { EntityKeySchema } from "@louver/contracts/key";
import { Form } from "@louver/ui/form";
import { SearchField } from "@louver/ui/search-field";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { AppRoute, flagRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  ClearedSearch: {},
  PressedShortcut: {},
  SubmittedSearch: {},
  TypedQuery: { query: Schema.String },
});

const SearchInput = Html.ref("FlagSearch", "input");

const focusInput = HtmlCommand.Focus.make({ ref: SearchInput }).pipe(
  Command.asNoop
);

/**
 * The search of the flag list. The text is in the address, and `/`, Command K and Control K lead to
 * the input. Enter opens the flag with the key `best`.
 */
export const FlagSearch = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "FlagSearch",
  props: Schema.Struct({
    best: Schema.Option(EntityKeySchema),
    route: AppRoute.subset(["Flags"]),
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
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
    ClearedSearch: (state) =>
      state
        .run(
          Router.patchSearch(AppRoute, state.props.route, { query: "" }).pipe(
            Command.asNoop
          )
        )
        .run(focusInput),
    PressedShortcut: (state) =>
      state
        .run(focusInput)
        .run(
          HtmlCommand.Select.make({ ref: SearchInput }).pipe(Command.asNoop)
        ),
    SubmittedSearch: (state) => {
      const { best, route } = state.props;

      return Option.match(best, {
        onNone: () => state.model,
        onSome: (flagKey) =>
          state.run(
            Router.push(
              AppRoute,
              flagRoute({ ...route.params, flagKey, search: route.search })
            ).pipe(Command.asNoop)
          ),
      });
    },
    TypedQuery: (state, { query }) =>
      state.run(
        Router.patchSearch(AppRoute, state.props.route, { query }).pipe(
          Command.asNoop
        )
      ),
  },
  view: (html) => {
    const { i18n } = html.reads;

    return html.search.children(
      Form(html, {
        children: [
          SearchField(html, {
            clear: {
              label: i18n.text("flags.searchClear"),
              onPress: Message.ClearedSearch(),
            },
            element: html.input.ref(SearchInput).id("flag-search").attrs({
              "aria-keyshortcuts": "/ Meta+K Control+K",
              autocapitalize: "none",
              autocorrect: "off",
              enterkeyhint: "search",
            }),
            label: i18n.text("flags.search"),
            onUpdate: (query) => Message.TypedQuery({ query }),
            shortcut: "/",
            value: html.props.route.search.query,
          }),
        ],
        onSubmit: Message.SubmittedSearch(),
      })
    );
  },
});
