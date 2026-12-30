import { EntityKeySchema } from "@louver/contracts/key";
import { Form } from "@louver/ui/form";
import { SearchField } from "@louver/ui/search-field";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { searchShortcuts } from "#dashboard/components/page/search-shortcuts.ts";
import { AppRoute, flagRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  ChangedQuestion: {},
  ClearedSearch: {},
  LeftSearch: {},
  PressedShortcut: {},
  SubmittedSearch: {},
  TypedQuery: { query: Schema.String },
});

const SearchInput = Html.ref("FlagSearch", "input");

const focusInput = HtmlCommand.Focus.make({ ref: SearchInput }).pipe(
  Command.asNoop
);

/** How far the list is with its question. With `answered` it shows the flags that the address asks for. */
export const AnswerSchema = Schema.Literals(["answered", "failed", "waiting"]);

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({ isSubmitted: Schema.Boolean }),
  name: "FlagSearch",
  props: Schema.Struct({
    answer: AnswerSchema,
    best: Schema.Option(EntityKeySchema),
    route: AppRoute.subset(["Flags"]),
  }),
  reads: { i18n: Texts },
  restore: false,
});

const submit = Definition.update("SubmittedSearch", (state) => {
  const { answer, best, route } = state.props;
  const next = state.evolve({ isSubmitted: answer === "waiting" });

  return best.pipe(
    Option.filter(() => answer === "answered"),
    Option.match({
      onNone: () => next,
      onSome: (flagKey) =>
        next.run(
          Router.push(
            AppRoute,
            flagRoute({ ...route.params, flagKey, search: route.search })
          ).pipe(Command.asNoop)
        ),
    })
  );
});

/**
 * The search of the flag list. The text is in the address, and `/`, Command K and Control K lead to
 * the input. Enter opens the flag with the key `best`, and waits until the list has the `answer`. It
 * opens nothing if the person leaves the input or changes the text, a filter, the order or the
 * environment before that.
 */
export const FlagSearch = Definition.make({
  init: () => ({ isSubmitted: false }),
  onPropsChange: ({ answer, route }, previous) => {
    if (AppRoute.print(route) !== AppRoute.print(previous.route)) {
      return Message.ChangedQuestion();
    }

    return answer === previous.answer ? undefined : Message.ArrivedAnswer();
  },
  subscriptions: () => [searchShortcuts(Message.PressedShortcut())],
  update: {
    ArrivedAnswer: (state) =>
      state.model.isSubmitted
        ? submit(state, Message.SubmittedSearch())
        : state.model,
    ChangedQuestion: (state) => state.evolve({ isSubmitted: false }),
    ClearedSearch: (state) =>
      state
        .evolve({ isSubmitted: false })
        .run(
          Router.patchSearch(AppRoute, state.props.route, { query: "" }).pipe(
            Command.asNoop
          )
        )
        .run(focusInput),
    LeftSearch: (state) => state.evolve({ isSubmitted: false }),
    PressedShortcut: (state) =>
      state
        .evolve({ isSubmitted: false })
        .run(focusInput)
        .run(
          HtmlCommand.Select.make({ ref: SearchInput }).pipe(Command.asNoop)
        ),
    SubmittedSearch: submit,
    TypedQuery: (state, { query }) =>
      state
        .evolve({ isSubmitted: false })
        .run(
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
            element: html.input
              .ref(SearchInput)
              .id("flag-search")
              .attrs({
                "aria-keyshortcuts": "/ Meta+K Control+K",
                autocapitalize: "none",
                autocorrect: "off",
                enterkeyhint: "search",
              })
              .on("focusout", Message.LeftSearch()),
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
